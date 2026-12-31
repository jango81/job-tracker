import { Logger } from '@nestjs/common';
import { VACANCY_PAGE_TEXT } from '../../test/builders/vacancy-page.builder.js';
import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { LogoLogResult } from './enums/logo-log-result.enum.js';
import { VacancyExtractionFailureReason } from './enums/vacancy-extraction-failure-reason.enum.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VacancyExtractionLogger } from './vacancy-extraction-logger.js';
import { VacancyExtractionRecord } from './vacancy-extraction-record.js';

const USER_ID = 'user-1';
const LINK = 'https://jobs.example.com/backend?token=secret-token';

describe('VacancyExtractionLogger.write', () => {
  let log: ReturnType<typeof vi.spyOn>;
  let logger: VacancyExtractionLogger;

  beforeEach(() => {
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    logger = new VacancyExtractionLogger();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one info line with the user, the host, the result, the counts and the duration', () => {
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setJobPostingFound(true);
    record.attemptStarted();
    record.attemptStarted();
    record.usageReported({ inputTokens: 1200, outputTokens: 90 });
    record.setResult(ExtractionLogResult.SUCCESS);

    logger.write(USER_ID, record, 1234);

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({
      msg: 'vacancy extraction',
      userId: USER_ID,
      host: 'jobs.example.com',
      model: 'deepseek-flash',
      result: 'success',
      jobPostingFound: true,
      inputTokens: 1200,
      outputTokens: 90,
      attempts: 2,
      modelFailureReason: null,
      providerStatus: null,
      networkCode: null,
      refunded: null,
      notesShortened: false,
      logoResult: null,
      durationMs: 1234,
    });
  });

  it('logs what happened to the logo', () => {
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setLogoResult(LogoLogResult.REFUSED);

    logger.write(USER_ID, record, 1);

    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ logoResult: 'refused' }),
    );
  });

  it('logs notesShortened true when the draft notes were shortened', () => {
    const info = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.SUCCESS);
    record.setNotesShortened(true);

    logger.write(USER_ID, record, 1);

    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ notesShortened: true }),
    );
  });

  it('writes a model failure at warn level with the provider status, and no message', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.MODEL_FAILED);
    record.setModelFailure(
      new VacancyExtractionError(
        VacancyExtractionFailureReason.MODEL_ERROR,
        new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 402 }),
      ),
    );

    logger.write(USER_ID, record, 5);

    expect(log).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        result: 'model failed',
        modelFailureReason: 'http-status',
        providerStatus: 402,
        networkCode: null,
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('LLM request failed');
  });

  it('writes a network failure with its machine code', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.MODEL_FAILED);
    record.setModelFailure(
      new VacancyExtractionError(
        VacancyExtractionFailureReason.MODEL_ERROR,
        new LlmClientError(LlmClientErrorReason.NETWORK, {
          code: 'ECONNREFUSED',
        }),
      ),
    );

    logger.write(USER_ID, record, 5);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        modelFailureReason: 'network',
        providerStatus: null,
        networkCode: 'ECONNREFUSED',
      }),
    );
  });

  it('writes an invalid answer with its reason and no status or code', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.MODEL_FAILED);
    record.setModelFailure(
      new VacancyExtractionError(
        VacancyExtractionFailureReason.INVALID_ANSWER,
        null,
      ),
    );

    logger.write(USER_ID, record, 5);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        modelFailureReason: 'invalid-answer',
        providerStatus: null,
        networkCode: null,
      }),
    );
  });

  it('drops a network code that is not a plain machine token', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.MODEL_FAILED);
    record.setModelFailure(
      new VacancyExtractionError(
        VacancyExtractionFailureReason.MODEL_ERROR,
        new LlmClientError(LlmClientErrorReason.NETWORK, {
          code: 'connect to 10.0.0.5 failed',
        }),
      ),
    );

    logger.write(USER_ID, record, 5);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ networkCode: null }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('10.0.0.5');
  });

  it('writes every other result at info level', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.TIMEOUT);

    logger.write(USER_ID, record, 5);

    expect(log).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('never writes the full link, its path or query, or any page text', () => {
    const record = new VacancyExtractionRecord(LINK, 'deepseek-flash');
    record.setResult(ExtractionLogResult.NOT_RECOGNISED);

    logger.write(USER_ID, record, 5);

    const written = JSON.stringify(log.mock.calls);
    expect(written).not.toContain('secret-token');
    expect(written).not.toContain('/backend');
    expect(written).not.toContain(VACANCY_PAGE_TEXT);
  });
});
