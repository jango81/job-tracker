import { getEventListeners } from 'node:events';
import { ExtractionTimeoutError } from '@/vacancy-extraction/exceptions/extraction-timeout.error.js';
import { PageFailureReason } from '@/vacancy-extraction/page/enums/page-failure-reason.enum.js';
import { PageLoadError } from '@/vacancy-extraction/page/exceptions/page-load.error.js';
import { ClientDisconnectedError } from './client-disconnected.error.js';
import { DeadlineRunner } from './deadline-runner.js';

const TOTAL_TIMEOUT_MS = 35_000;
const PAGE_DEADLINE_MS = 10_000;
const extractionTimeout = () => new ExtractionTimeoutError();
const pageTimeout = () => new PageLoadError(PageFailureReason.TIMEOUT);
const never = () => new Promise<never>(() => undefined);

describe('DeadlineRunner.run', () => {
  const runner = new DeadlineRunner();
  let caller: AbortController;

  beforeEach(() => {
    vi.useFakeTimers();
    caller = new AbortController();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('with an extraction timeout', () => {
    it('resolves with the value when the operation finishes within the time limit', async () => {
      const result = runner.run(
        new AbortController().signal,
        TOTAL_TIMEOUT_MS,
        extractionTimeout,
        async () => 'done',
      );

      await expect(result).resolves.toBe('done');
    });

    it('rejects with ExtractionTimeoutError and aborts the operation when the time limit passes', async () => {
      let operationSignal: AbortSignal | undefined;
      const result = runner.run(
        new AbortController().signal,
        TOTAL_TIMEOUT_MS,
        extractionTimeout,
        (signal) => {
          operationSignal = signal;
          return never();
        },
      );
      const assertion = expect(result).rejects.toBeInstanceOf(
        ExtractionTimeoutError,
      );

      await vi.advanceTimersByTimeAsync(TOTAL_TIMEOUT_MS);

      await assertion;
      expect(operationSignal?.aborted).toBe(true);
    });

    it('rejects with the caller abort reason, unchanged, when the caller aborts first', async () => {
      const disconnect = new ClientDisconnectedError();
      const result = runner.run(
        caller.signal,
        TOTAL_TIMEOUT_MS,
        extractionTimeout,
        never,
      );

      caller.abort(disconnect);

      await expect(result).rejects.toBe(disconnect);
    });

    it('rejects at once when the caller had already aborted', async () => {
      const disconnect = new ClientDisconnectedError();
      caller.abort(disconnect);

      await expect(
        runner.run(
          caller.signal,
          TOTAL_TIMEOUT_MS,
          extractionTimeout,
          async () => 'never',
        ),
      ).rejects.toBe(disconnect);
    });
  });

  describe('with a page timeout', () => {
    it('returns the value of the operation and leaves no timer or listener', async () => {
      const result = await runner.run(
        caller.signal,
        PAGE_DEADLINE_MS,
        pageTimeout,
        () => Promise.resolve('page'),
      );

      expect(result).toBe('page');
      expect(vi.getTimerCount()).toBe(0);
      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
    });

    it('rethrows the error of the operation and leaves no timer or listener', async () => {
      const failure = new Error('operation failed');

      await expect(
        runner.run(caller.signal, PAGE_DEADLINE_MS, pageTimeout, () =>
          Promise.reject(failure),
        ),
      ).rejects.toBe(failure);
      expect(vi.getTimerCount()).toBe(0);
      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
    });

    it('fails with a timeout when the operation ignores the signal', async () => {
      const assertion = expect(
        runner.run(caller.signal, PAGE_DEADLINE_MS, pageTimeout, never),
      ).rejects.toEqual(new PageLoadError(PageFailureReason.TIMEOUT));

      await vi.advanceTimersByTimeAsync(PAGE_DEADLINE_MS);

      await assertion;
    });

    it('is still running just before the limit', async () => {
      const settled = vi.fn();
      runner
        .run(caller.signal, PAGE_DEADLINE_MS, pageTimeout, never)
        .then(settled, settled);

      await vi.advanceTimersByTimeAsync(PAGE_DEADLINE_MS - 1);

      expect(settled).not.toHaveBeenCalled();
      caller.abort();
    });

    it('aborts the signal of the operation with the timeout error', async () => {
      let operationSignal: AbortSignal | undefined;
      const assertion = expect(
        runner.run(caller.signal, PAGE_DEADLINE_MS, pageTimeout, (signal) => {
          operationSignal = signal;
          return never();
        }),
      ).rejects.toThrow(PageLoadError);

      await vi.advanceTimersByTimeAsync(PAGE_DEADLINE_MS);
      await assertion;

      expect(operationSignal?.reason).toEqual(
        new PageLoadError(PageFailureReason.TIMEOUT),
      );
    });

    it('rethrows the abort reason of the caller unchanged', async () => {
      const reason = new Error('client disconnected');
      const result = runner.run(
        caller.signal,
        PAGE_DEADLINE_MS,
        pageTimeout,
        never,
      );

      caller.abort(reason);

      await expect(result).rejects.toBe(reason);
    });

    it('does not start the operation when the caller has already aborted', async () => {
      const reason = new Error('client disconnected');
      const operation = vi.fn(never);
      caller.abort(reason);

      await expect(
        runner.run(caller.signal, PAGE_DEADLINE_MS, pageTimeout, operation),
      ).rejects.toBe(reason);
      expect(operation).not.toHaveBeenCalled();
    });
  });
});
