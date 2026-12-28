import { ClientDisconnectedError } from '@/common/cancellation/client-disconnected.error.js';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { VacancyExtractionFailureReason } from './enums/vacancy-extraction-failure-reason.enum.js';
import { ExtractionAlreadyRunningException } from './exceptions/extraction-already-running.exception.js';
import { ExtractionBusyException } from './exceptions/extraction-busy.exception.js';
import { ExtractionTimeoutError } from './exceptions/extraction-timeout.error.js';
import { ExtractionUnavailableTodayException } from './exceptions/extraction-unavailable-today.exception.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VacancyNotRecognizedException } from './exceptions/vacancy-not-recognized.exception.js';
import { VacancyPageUnavailableException } from './exceptions/vacancy-page-unavailable.exception.js';
import { VacancyExtractionFailurePolicy } from './vacancy-extraction-failure-policy.js';

const policy = new VacancyExtractionFailurePolicy();

/** A client signal that is still connected. */
const CONNECTED = new AbortController().signal;

/** A client signal aborted with the given reason. */
function disconnectedWith(reason: unknown): AbortSignal {
  const controller = new AbortController();
  controller.abort(reason);
  return controller.signal;
}

describe('VacancyExtractionFailurePolicy.decide', () => {
  it('logs a disconnect as cancelled, refunds nothing and rethrows the client abort reason', () => {
    const reason = new ClientDisconnectedError();

    expect(
      policy.decide(new Error('ignored'), disconnectedWith(reason)),
    ).toEqual({
      result: ExtractionLogResult.CANCELLED,
      refund: false,
      error: reason,
    });
  });

  it('replaces our time-limit error with the client abort reason when the client left at the same time', () => {
    const reason = new ClientDisconnectedError();

    const decision = policy.decide(
      new ExtractionTimeoutError(),
      disconnectedWith(reason),
    );

    expect(decision.error).toBe(reason);
    expect(decision.error).not.toBeInstanceOf(ExtractionTimeoutError);
    expect(decision.refund).toBe(false);
  });

  it('replaces a page error with the client abort reason when the client left at the same time', () => {
    const reason = new ClientDisconnectedError();

    const decision = policy.decide(
      new VacancyPageUnavailableException(),
      disconnectedWith(reason),
    );

    expect(decision).toEqual({
      result: ExtractionLogResult.CANCELLED,
      refund: false,
      error: reason,
    });
  });

  it('turns a model failure into a 503 and refunds the attempt', () => {
    const modelError = new VacancyExtractionError({
      reason: VacancyExtractionFailureReason.MODEL_ERROR,
      llmError: null,
      usage: { inputTokens: 0, outputTokens: 0 },
      attempts: 1,
    });

    const decision = policy.decide(modelError, CONNECTED);

    expect(decision.result).toBe(ExtractionLogResult.MODEL_FAILED);
    expect(decision.refund).toBe(true);
    expect(decision.error).toBeInstanceOf(DependencyUnavailableException);
    expect(decision).toMatchObject({ error: { cause: modelError } });
  });

  it('turns our own time limit into a 503 and refunds the attempt', () => {
    const timeout = new ExtractionTimeoutError();

    const decision = policy.decide(timeout, CONNECTED);

    expect(decision.result).toBe(ExtractionLogResult.TIMEOUT);
    expect(decision.refund).toBe(true);
    expect(decision.error).toBeInstanceOf(DependencyUnavailableException);
  });

  it.each([
    [
      new VacancyPageUnavailableException(),
      ExtractionLogResult.PAGE_UNAVAILABLE,
    ],
    [new VacancyNotRecognizedException(), ExtractionLogResult.NOT_RECOGNISED],
    [new RateLimitedException(30), ExtractionLogResult.LIMIT],
    [
      new ExtractionAlreadyRunningException(),
      ExtractionLogResult.ALREADY_RUNNING,
    ],
    [new ExtractionUnavailableTodayException(), ExtractionLogResult.LIMIT],
    [new DependencyUnavailableException(), ExtractionLogResult.UNAVAILABLE],
    [new ExtractionBusyException(), ExtractionLogResult.UNAVAILABLE],
  ])('keeps %s as the error and does not refund', (error, result) => {
    expect(policy.decide(error, CONNECTED)).toEqual({
      result,
      refund: false,
      error,
    });
  });

  it('refunds an unexpected error and keeps it unchanged', () => {
    const unexpected = new TypeError('unexpected');

    expect(policy.decide(unexpected, CONNECTED)).toEqual({
      result: ExtractionLogResult.UNAVAILABLE,
      refund: true,
      error: unexpected,
    });
  });
});
