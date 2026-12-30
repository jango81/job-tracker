import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { DEFAULT_EXTRACTION_QUOTA_LIMITS } from './quota/extraction-quota.constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { ClientDisconnectedError } from '@/common/cancellation/client-disconnected.error.js';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import type { ExtractVacancyDto } from './dto/extract-vacancy.dto.js';
import { ExtractionAvailabilityStatus } from './enums/extraction-availability-status.enum.js';
import { ExtractionQuotaChargeOutcome } from './quota/enums/extraction-quota-charge-outcome.enum.js';
import { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { ExtractionUnavailableTodayException } from './exceptions/extraction-unavailable-today.exception.js';
import { VacancyNotRecognizedException } from './exceptions/vacancy-not-recognized.exception.js';
import { VacancyPageUnavailableException } from './exceptions/vacancy-page-unavailable.exception.js';
import { ExtractionQuotaService } from './quota/extraction-quota.service.js';
import { ExtractionQuotaWindow } from './quota/extraction-quota-window.js';
import { UserExtractionSlots } from './user-extraction-slots.js';
import { VacancyPageReader } from './page/vacancy-page-reader.js';
import { PageReadLimiter } from './page-read-limiter.js';
import { DraftCleaner } from './extractor/draft-cleaner.js';
import { DraftGrounder } from './extractor/draft-grounder.js';
import { TextNormalizer } from './text-normalizer.js';
import { CompanyNameMatcher } from './logo/company-name.matcher.js';
import { LogoCandidateFinder } from './logo/logo-candidate.finder.js';
import type { LogoImageLoader } from './logo/logo-image-loader.js';
import { VacancyLogoService } from './logo/vacancy-logo.service.js';
import type { LogoClaims } from '@/logos/logo-claims.js';
import { LogoStorageError } from '@/logos/logo-storage.error.js';
import { LogoStorageErrorReason } from '@/logos/enums/logo-storage-error-reason.enum.js';
import { ExtractionAnswerReader } from './extractor/extraction-answer.reader.js';
import { NotesComposer } from './extractor/notes-composer.js';
import { PageInputBuilder } from './extractor/page-input.builder.js';
import { TextLimiter } from './extractor/text-limiter.js';
import { TextSanitizer } from './extractor/text-sanitizer.js';
import { VacancyPromptBuilder } from './extractor/vacancy-prompt.builder.js';
import { VacancyExtractor } from './vacancy-extractor.js';
import { VacancyExtractionFailurePolicy } from './vacancy-extraction-failure-policy.js';
import { VacancyExtractionLogger } from './vacancy-extraction-logger.js';
import { VacancyExtractionPipeline } from './vacancy-extraction-pipeline.js';
import { VacancyExtractionService } from './vacancy-extraction.service.js';
import type { ExtractionQuota } from './quota/interfaces/extraction-quota.interface.js';
import type { ExtractionQuotaAvailability } from './quota/interfaces/extraction-quota-availability.interface.js';
import type { ExtractionQuotaChargeResult } from './quota/interfaces/extraction-quota-charge-result.type.js';
import type { ExtractionQuotaReceipt } from './quota/interfaces/extraction-quota-receipt.interface.js';
import type { VacancyPage } from './interfaces/vacancy-page.interface.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import { FakeLlmClient, HANG } from '../../test/doubles/fake-llm-client.js';
import { FakeVacancyPageReader } from '../../test/doubles/fake-vacancy-page-reader.js';
import {
  FAKE_LOGO,
  FakeLogoImageLoader,
} from '../../test/doubles/fake-logo-image-loader.js';
import { FakeLogoStorage } from '../../test/doubles/fake-logo-storage.js';
import {
  buildJobPosting,
  buildPageImage,
  buildVacancyPage,
  VACANCY_PAGE_TEXT,
} from '../../test/builders/vacancy-page.builder.js';

const USER_ID = 'user-1';
const LINK = 'https://jobs.example.com/backend-developer?token=secret-token';
const NOON_UTC = new Date('2026-12-28T12:00:00.000Z');
/** Seconds from noon UTC to the next midnight UTC. */
const SECONDS_TO_MIDNIGHT = 43_200;

const RECEIPT: ExtractionQuotaReceipt = {
  userId: USER_ID,
  day: '2026-12-28',
  chargeId: 'charge-1',
};
const QUOTA_AFTER_CHARGE: ExtractionQuota = {
  limit: 30,
  remaining: 29,
  resetsAt: '2026-12-29T00:00:00Z',
};
const QUOTA_WITH_ATTEMPTS: ExtractionQuota = {
  ...QUOTA_AFTER_CHARGE,
  remaining: 10,
};
const USAGE: LlmTokenUsage = { inputTokens: 1200, outputTokens: 90 };
const VACANCY_ANSWER = {
  isVacancy: true,
  company: 'Acme Oy',
  role: 'Backend Developer',
  notes: {
    status: null,
    location: 'Helsinki, hybrid work.',
    employment: null,
    salary: null,
    published: null,
    deadline: null,
    startDate: null,
    requirements: [],
    tech: [],
    advantages: [],
    tasks: [],
    offer: [],
    other: [],
  },
};
const EMPTY_ANSWER = {
  isVacancy: false,
  company: null,
  role: null,
  notes: null,
};

/** Quota service with scripted answers; the Redis-backed behaviour is tested elsewhere. */
class QuotaStub extends ExtractionQuotaService {
  readonly availabilityOf =
    vi.fn<(userId: string) => Promise<ExtractionQuotaAvailability>>();
  readonly chargeOf =
    vi.fn<(userId: string) => Promise<ExtractionQuotaChargeResult>>();
  readonly refundOf =
    vi.fn<(receipt: ExtractionQuotaReceipt) => Promise<boolean>>();

  override getAvailability(
    userId: string,
  ): Promise<ExtractionQuotaAvailability> {
    return this.availabilityOf(userId);
  }

  override charge(userId: string): Promise<ExtractionQuotaChargeResult> {
    return this.chargeOf(userId);
  }

  override refund(receipt: ExtractionQuotaReceipt): Promise<boolean> {
    return this.refundOf(receipt);
  }
}

/** Redis double; the quota stub overrides every method that would use it. */
class RedisStub implements Pick<Redis, 'eval' | 'mget'> {
  readonly eval = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  readonly mget = vi.fn<(...keys: unknown[]) => Promise<(string | null)[]>>();
}

/** Lets pending promise callbacks and immediate timers run; timers stay fake. */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Builds the service with real collaborators, a fake model and page reader, and the quota stub. */
function buildService(
  llm: FakeLlmClient,
  reader: VacancyPageReader,
  quota: QuotaStub,
  storage: FakeLogoStorage = new FakeLogoStorage(),
  loader: FakeLogoImageLoader = new FakeLogoImageLoader(),
): VacancyExtractionService {
  const textLimiter = new TextLimiter();
  const sanitizer = new TextSanitizer();
  const extractor = new VacancyExtractor(
    llm,
    new VacancyPromptBuilder(new PageInputBuilder(textLimiter, sanitizer)),
    new ExtractionAnswerReader(),
    new DraftGrounder(new TextNormalizer()),
    new DraftCleaner(textLimiter, sanitizer),
    new NotesComposer(textLimiter),
  );
  const window = new ExtractionQuotaWindow();
  const limiter = new PageReadLimiter();
  const pipeline = new VacancyExtractionPipeline(
    llm,
    reader,
    limiter,
    extractor,
    quota,
    window,
  );
  const normalizer = new TextNormalizer();
  const logo = new VacancyLogoService(
    storage,
    new LogoCandidateFinder(new CompanyNameMatcher(normalizer), normalizer),
    loader as unknown as LogoImageLoader,
    { add: async () => true } as unknown as LogoClaims,
    limiter,
    new DeadlineRunner(),
  );
  return new VacancyExtractionService(
    llm,
    quota,
    pipeline,
    new DeadlineRunner(),
    new UserExtractionSlots(),
    new VacancyExtractionFailurePolicy(),
    new VacancyExtractionLogger(),
    logo,
  );
}

/** Ignores its signal for the first read, so the abandoned work never settles; later reads answer. */
class StuckOnceReader extends VacancyPageReader {
  private calls = 0;

  async read(_url: string, signal: AbortSignal): Promise<VacancyPage> {
    this.calls += 1;
    if (this.calls === 1) {
      return new Promise<never>(() => undefined);
    }
    signal.throwIfAborted();
    return buildVacancyPage();
  }
}

/** Ignores its signal; the test decides when the page read returns. */
class LateReader extends VacancyPageReader {
  private release: (page: VacancyPage) => void = () => undefined;

  read(_url: string, _signal: AbortSignal): Promise<VacancyPage> {
    return new Promise<VacancyPage>((resolve) => {
      this.release = resolve;
    });
  }

  finish(page: VacancyPage): void {
    this.release(page);
  }
}

describe('VacancyExtractionService', () => {
  let llm: FakeLlmClient;
  let reader: FakeVacancyPageReader;
  let quota: QuotaStub;
  let service: VacancyExtractionService;

  /** Runs one extraction with the given link and language. */
  function extract(
    dto: ExtractVacancyDto = { url: LINK },
    signal: AbortSignal = new AbortController().signal,
  ) {
    return service.extract(USER_ID, dto, signal);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOON_UTC);
    llm = new FakeLlmClient();
    reader = new FakeVacancyPageReader();
    quota = new QuotaStub(
      new RedisStub(),
      new ExtractionQuotaWindow(),
      new ErrorCodeReader(),
      new TimeoutRunner(),
      DEFAULT_EXTRACTION_QUOTA_LIMITS,
    );
    quota.availabilityOf.mockResolvedValue({
      quota: QUOTA_WITH_ATTEMPTS,
      applicationLimitReached: false,
    });
    quota.chargeOf.mockResolvedValue({
      outcome: ExtractionQuotaChargeOutcome.CHARGED,
      quota: QUOTA_AFTER_CHARGE,
      receipt: RECEIPT,
    });
    quota.refundOf.mockResolvedValue(true);
    service = buildService(llm, reader, quota);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('availability', () => {
    it('reports disabled without reading the quota when no model is configured', async () => {
      llm = new (class extends FakeLlmClient {
        override readonly isConfigured = false;
      })();
      service = buildService(llm, reader, quota);

      const availability = await service.availability(USER_ID);

      expect(availability).toEqual({
        status: ExtractionAvailabilityStatus.DISABLED,
        quota: null,
      });
      expect(quota.availabilityOf).not.toHaveBeenCalled();
    });

    it('reports unavailable-today when the application-wide limit is used up', async () => {
      quota.availabilityOf.mockResolvedValue({
        quota: QUOTA_WITH_ATTEMPTS,
        applicationLimitReached: true,
      });

      const availability = await service.availability(USER_ID);

      expect(availability.status).toBe(
        ExtractionAvailabilityStatus.UNAVAILABLE_TODAY,
      );
      expect(availability.quota).toEqual(QUOTA_WITH_ATTEMPTS);
    });

    it('reports available with zero remaining when the user has no attempts left', async () => {
      quota.availabilityOf.mockResolvedValue({
        quota: { ...QUOTA_WITH_ATTEMPTS, remaining: 0 },
        applicationLimitReached: false,
      });

      const availability = await service.availability(USER_ID);

      expect(availability).toEqual({
        status: ExtractionAvailabilityStatus.AVAILABLE,
        quota: { ...QUOTA_WITH_ATTEMPTS, remaining: 0 },
      });
    });
  });

  describe('extract: success', () => {
    it('returns the draft and the quota after the charged attempt', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      const outcome = await extract();

      expect(outcome).toEqual({
        draft: {
          company: 'Acme Oy',
          role: 'Backend Developer',
          notes: '**Location:** Helsinki, hybrid work.',
          notesShortened: false,
        },
        quota: QUOTA_AFTER_CHARGE,
        logoKey: null,
      });
    });

    it('asks the model for English notes when no language is given', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await extract();

      expect(JSON.stringify(llm.requests[0]?.messages)).toContain('English');
    });

    it('asks the model for English notes when the language is en', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await extract({ url: LINK, language: ExtractionLanguage.ENGLISH });

      expect(JSON.stringify(llm.requests[0]?.messages)).toContain('English');
    });

    it('writes the one log line with the result, the host and the counts, but no page text or full link', async () => {
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await extract();

      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'vacancy extraction',
          userId: USER_ID,
          host: 'jobs.example.com',
          result: ExtractionLogResult.SUCCESS,
          model: 'fake-model',
          inputTokens: 1200,
          outputTokens: 90,
          attempts: 1,
        }),
      );
      const written = JSON.stringify(log.mock.calls);
      expect(written).not.toContain('secret-token');
      expect(written).not.toContain(VACANCY_PAGE_TEXT);
    });
  });

  describe('extract: refusals before the model', () => {
    it('refuses with 429 before the page is read when the user has no attempts left', async () => {
      quota.availabilityOf.mockResolvedValue({
        quota: { ...QUOTA_WITH_ATTEMPTS, remaining: 0 },
        applicationLimitReached: false,
      });

      await expect(extract()).rejects.toBeInstanceOf(RateLimitedException);
      expect(reader.reads).toHaveLength(0);
    });

    it('gives the seconds until the midnight UTC reset as Retry-After when the user has no attempts left', async () => {
      quota.availabilityOf.mockResolvedValue({
        quota: { ...QUOTA_WITH_ATTEMPTS, remaining: 0 },
        applicationLimitReached: false,
      });

      await expect(extract()).rejects.toMatchObject({
        retryAfterSeconds: SECONDS_TO_MIDNIGHT,
      });
    });

    it('refuses with 503 when the application-wide limit is used up, before the page is read', async () => {
      quota.availabilityOf.mockResolvedValue({
        quota: QUOTA_WITH_ATTEMPTS,
        applicationLimitReached: true,
      });

      await expect(extract()).rejects.toBeInstanceOf(
        ExtractionUnavailableTodayException,
      );
      expect(reader.reads).toHaveLength(0);
    });

    it('refuses with 503 when the model is not configured, and touches neither the page nor Redis', async () => {
      llm = new (class extends FakeLlmClient {
        override readonly isConfigured = false;
      })();
      service = buildService(llm, reader, quota);

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      expect(reader.reads).toHaveLength(0);
      expect(quota.availabilityOf).not.toHaveBeenCalled();
    });

    it('refuses with 429 when the charge finds the user limit reached', async () => {
      quota.chargeOf.mockResolvedValue({
        outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
        retryAfterSeconds: 60,
      });

      await expect(extract()).rejects.toMatchObject({
        retryAfterSeconds: 60,
      });
      expect(llm.requests).toHaveLength(0);
    });

    it('refuses with 503 when the charge finds the application limit reached', async () => {
      quota.chargeOf.mockResolvedValue({
        outcome: ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
      });

      await expect(extract()).rejects.toBeInstanceOf(
        ExtractionUnavailableTodayException,
      );
      expect(llm.requests).toHaveLength(0);
    });
  });

  describe('extract: the page', () => {
    it('answers vacancy-page-unavailable and charges nothing when the page cannot be read', async () => {
      reader.respondWith(new VacancyPageUnavailableException());

      await expect(extract()).rejects.toBeInstanceOf(
        VacancyPageUnavailableException,
      );
      expect(quota.chargeOf).not.toHaveBeenCalled();
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('answers vacancy-not-recognized and charges nothing when the page has too little content', async () => {
      reader.respondWith(buildVacancyPage({ text: 'Short page.' }));

      await expect(extract()).rejects.toBeInstanceOf(
        VacancyNotRecognizedException,
      );
      expect(quota.chargeOf).not.toHaveBeenCalled();
      expect(llm.requests).toHaveLength(0);
    });

    it('reads a page that has a JobPosting even when its text is short', async () => {
      reader.respondWith(
        buildVacancyPage({ text: 'Short.', jobPosting: buildJobPosting() }),
      );
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await expect(extract()).resolves.toMatchObject({
        draft: { company: 'Acme Oy' },
      });
    });
  });

  describe('extract: not recognised after the model', () => {
    it('answers vacancy-not-recognized when the model finds no vacancy, and keeps the attempt spent', async () => {
      llm.queue({ content: EMPTY_ANSWER, usage: USAGE });

      await expect(extract()).rejects.toBeInstanceOf(
        VacancyNotRecognizedException,
      );
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('answers vacancy-not-recognized when neither company nor role is on the page', async () => {
      llm.queue({
        content: {
          isVacancy: true,
          company: 'Other Ltd',
          role: 'Pilot',
          notes: null,
        },
        usage: USAGE,
      });

      await expect(extract()).rejects.toBeInstanceOf(
        VacancyNotRecognizedException,
      );
      expect(quota.refundOf).not.toHaveBeenCalled();
    });
  });

  describe('extract: failures after the charge', () => {
    it('refunds the attempt and answers 503 when the model call fails', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 500 }),
      );

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
    });

    it('makes one retry on an invalid answer, and refunds when the retry is invalid too', async () => {
      llm.queue(
        { content: 'not an object', usage: USAGE },
        { content: 'still not', usage: USAGE },
      );

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      expect(llm.requests).toHaveLength(2);
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
    });

    it('refunds the attempt and answers 503 when our total time limit passes during the model call', async () => {
      llm.queue(HANG);
      const pending = extract();
      const assertion = expect(pending).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );

      await vi.advanceTimersByTimeAsync(35_000);

      await assertion;
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
    });

    it('does not refund and rethrows the disconnect when the client leaves during the model call', async () => {
      llm.queue(HANG);
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();
      const disconnect = new ClientDisconnectedError();

      controller.abort(disconnect);

      await expect(pending).rejects.toBe(disconnect);
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('does not charge when the client leaves while the page is being read', async () => {
      reader.respondWith(HANG);
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();

      controller.abort(new ClientDisconnectedError());

      await expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError);
      expect(quota.chargeOf).not.toHaveBeenCalled();
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('refunds and rethrows an unexpected error unchanged after the charge', async () => {
      const unexpected = new TypeError('unexpected failure');
      llm.queue(unexpected);

      await expect(extract()).rejects.toBe(unexpected);
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
    });

    it('rethrows an unexpected error before the charge unchanged and refunds nothing', async () => {
      const unexpected = new TypeError('page reader broke');
      reader.respondWith(unexpected);

      await expect(extract()).rejects.toBe(unexpected);
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('answers 503 and refunds nothing when the charge itself cannot reach Redis', async () => {
      quota.chargeOf.mockRejectedValue(new DependencyUnavailableException());

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('logs a disconnect as cancelled', async () => {
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      llm.queue(HANG);
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();

      controller.abort(new ClientDisconnectedError());
      await expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError);

      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ result: ExtractionLogResult.CANCELLED }),
      );
    });
  });

  describe('extract: a charge that completes after the caller gave up', () => {
    /** Holds the charge in flight; the returned function lets it complete. */
    function holdCharge(): (result: ExtractionQuotaChargeResult) => void {
      let release!: (result: ExtractionQuotaChargeResult) => void;
      quota.chargeOf.mockReturnValue(
        new Promise<ExtractionQuotaChargeResult>((resolve) => {
          release = resolve;
        }),
      );
      return (result) => release(result);
    }

    const CHARGED_RESULT: ExtractionQuotaChargeResult = {
      outcome: ExtractionQuotaChargeOutcome.CHARGED,
      quota: QUOTA_AFTER_CHARGE,
      receipt: RECEIPT,
    };

    it('returns the late charge and never calls the model when the client leaves during the charge', async () => {
      const completeCharge = holdCharge();
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();
      const disconnect = new ClientDisconnectedError();

      controller.abort(disconnect);
      await expect(pending).rejects.toBe(disconnect);
      completeCharge(CHARGED_RESULT);
      await flush();

      expect(quota.refundOf).toHaveBeenCalledTimes(1);
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
      expect(llm.requests).toHaveLength(0);
    });

    it('returns the late charge once when our time limit passes during the charge', async () => {
      const completeCharge = holdCharge();
      const pending = extract();
      const assertion = expect(pending).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      await vi.advanceTimersByTimeAsync(35_000);
      await assertion;

      completeCharge(CHARGED_RESULT);
      await flush();

      expect(quota.refundOf).toHaveBeenCalledTimes(1);
      expect(quota.refundOf).toHaveBeenCalledWith(RECEIPT);
      expect(llm.requests).toHaveLength(0);
    });
  });

  describe('extract: the cause of a model failure in the log', () => {
    it('writes a provider 402 at warn level with its status and no error message', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      llm.queue(
        new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 402 }),
      );

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );

      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'vacancy extraction',
          result: ExtractionLogResult.MODEL_FAILED,
          modelFailureReason: 'http-status',
          providerStatus: 402,
          networkCode: null,
        }),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain(
        'LLM request failed',
      );
    });

    it('writes a network failure with its machine code', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      llm.queue(
        new LlmClientError(LlmClientErrorReason.NETWORK, {
          code: 'ECONNREFUSED',
        }),
      );

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );

      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          modelFailureReason: 'network',
          providerStatus: null,
          networkCode: 'ECONNREFUSED',
        }),
      );
    });

    it('writes an invalid answer with the invalid-answer reason after the retry', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      llm.queue(
        { content: 'not an object', usage: USAGE },
        { content: 'still not', usage: USAGE },
      );

      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );

      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          modelFailureReason: 'invalid-answer',
          providerStatus: null,
          networkCode: null,
          attempts: 2,
          inputTokens: 2400,
          outputTokens: 180,
        }),
      );
    });
  });

  describe('extract: the model progress is kept when the caller gives up', () => {
    it('logs the attempts and tokens of a first invalid answer when the time limit passes during the retry', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      llm.queue({ content: 'not an object', usage: USAGE }, HANG);
      const pending = extract();
      const assertion = expect(pending).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );

      await vi.advanceTimersByTimeAsync(35_000);

      await assertion;
      const entry = [...warn.mock.calls, ...log.mock.calls].find(
        (call) => (call[0] as { msg?: string }).msg === 'vacancy extraction',
      );
      expect(entry?.[0]).toMatchObject({
        result: ExtractionLogResult.TIMEOUT,
        attempts: 2,
        inputTokens: 1200,
        outputTokens: 90,
      });
    });

    it('logs the attempts and tokens of a first invalid answer when the client leaves during the retry', async () => {
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      llm.queue({ content: 'not an object', usage: USAGE }, HANG);
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();
      const disconnect = new ClientDisconnectedError();

      controller.abort(disconnect);

      await expect(pending).rejects.toBe(disconnect);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          result: ExtractionLogResult.CANCELLED,
          attempts: 2,
          inputTokens: 1200,
          outputTokens: 90,
        }),
      );
    });
  });

  describe('extract: one running extraction per user', () => {
    it('logs a second extraction of the same user as already running', async () => {
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      reader.respondWith(HANG);
      const controller = new AbortController();
      const first = extract({ url: LINK }, controller.signal);
      await flush();

      await expect(extract()).rejects.toBeInstanceOf(RateLimitedException);

      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ result: 'already running' }),
      );
      controller.abort(new ClientDisconnectedError());
      await expect(first).rejects.toBeInstanceOf(ClientDisconnectedError);
    });

    it('refuses a second extraction of the same user while the first waits for the page, before any read or charge', async () => {
      reader.respondWith(HANG);
      const controller = new AbortController();
      const first = extract({ url: LINK }, controller.signal);
      await flush();

      await expect(extract()).rejects.toMatchObject({
        retryAfterSeconds: 5,
      });
      expect(reader.reads).toHaveLength(1);
      expect(quota.chargeOf).not.toHaveBeenCalled();

      controller.abort(new ClientDisconnectedError());
      await expect(first).rejects.toBeInstanceOf(ClientDisconnectedError);
    });

    it('lets another user extract while the first user is busy', async () => {
      reader.respondWith(HANG);
      const controller = new AbortController();
      const first = extract({ url: LINK }, controller.signal);
      await flush();
      reader.respondWith(buildVacancyPage());
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await expect(
        service.extract('user-2', { url: LINK }, new AbortController().signal),
      ).resolves.toMatchObject({ draft: { company: 'Acme Oy' } });

      controller.abort(new ClientDisconnectedError());
      await expect(first).rejects.toBeInstanceOf(ClientDisconnectedError);
    });

    it('lets the user retry at once after a cancel, even though the abandoned page read never settles', async () => {
      const stuck = new StuckOnceReader();
      service = buildService(llm, stuck, quota);
      const controller = new AbortController();
      const first = extract({ url: LINK }, controller.signal);
      await flush();

      controller.abort(new ClientDisconnectedError());
      await expect(first).rejects.toBeInstanceOf(ClientDisconnectedError);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await expect(extract()).resolves.toMatchObject({
        draft: { company: 'Acme Oy' },
      });
    });

    it('frees the user slot after a failed extraction', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 500 }),
      );
      await expect(extract()).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await expect(extract()).resolves.toMatchObject({
        draft: { company: 'Acme Oy' },
      });
    });
  });

  describe('extract: the wait for the user reset is taken from the quota that was read', () => {
    it('gives one second when midnight passed between the quota read and the answer', async () => {
      quota.availabilityOf.mockImplementation(async () => {
        vi.setSystemTime(new Date('2026-12-29T00:00:01.000Z'));
        return {
          quota: { ...QUOTA_WITH_ATTEMPTS, remaining: 0 },
          applicationLimitReached: false,
        };
      });

      await expect(extract()).rejects.toMatchObject({ retryAfterSeconds: 1 });
    });
  });

  describe('extract: a page that arrives after the caller gave up is never charged', () => {
    it('does not charge when the page read returns after the client left', async () => {
      const late = new LateReader();
      service = buildService(llm, late, quota);
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();
      const disconnect = new ClientDisconnectedError();

      controller.abort(disconnect);
      await expect(pending).rejects.toBe(disconnect);
      late.finish(buildVacancyPage());
      await flush();

      expect(quota.chargeOf).not.toHaveBeenCalled();
      expect(llm.requests).toHaveLength(0);
    });
  });

  describe('extract: the company logo', () => {
    const PAGE_WITH_LOGO = buildVacancyPage({
      images: [buildPageImage({ src: '/acme-logo.png' })],
    });
    const DRAFT = {
      company: 'Acme Oy',
      role: 'Backend Developer',
      notes: '**Location:** Helsinki, hybrid work.',
      notesShortened: false,
    };

    let storage: FakeLogoStorage;
    let loader: FakeLogoImageLoader;
    let log: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      storage = new FakeLogoStorage();
      loader = new FakeLogoImageLoader();
      reader.respondWith(PAGE_WITH_LOGO);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      service = buildService(llm, reader, quota, storage, loader);
    });

    it('returns the key of the stored logo and logs the result, without the address or the key', async () => {
      const outcome = await extract();

      expect(outcome.logoKey).toMatch(/^[0-9a-f]{64}$/);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ logoResult: 'stored' }),
      );
      const written = JSON.stringify(log.mock.calls);
      expect(written).not.toContain('acme-logo');
      expect(written).not.toContain(outcome.logoKey);
    });

    it('keeps the draft and the quota and refunds nothing when the logo fails', async () => {
      storage.failWith(
        new LogoStorageError(LogoStorageErrorReason.HTTP_STATUS, 500),
      );

      const outcome = await extract();

      expect(outcome).toEqual({
        draft: DRAFT,
        quota: QUOTA_AFTER_CHARGE,
        logoKey: null,
      });
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it("keeps the user's slot while the logo step runs", async () => {
      vi.spyOn(loader, 'loadFirst').mockReturnValue(
        new Promise<never>(() => undefined),
      );
      const first = extract();
      await flush();

      await expect(extract()).rejects.toBeInstanceOf(RateLimitedException);

      await vi.advanceTimersByTimeAsync(5_000);
      await expect(first).resolves.toMatchObject({ logoKey: null });
    });

    it('does not count the logo step against the 35 s of the extraction', async () => {
      let completeCharge!: (result: ExtractionQuotaChargeResult) => void;
      quota.chargeOf.mockReturnValue(
        new Promise((resolve) => {
          completeCharge = resolve;
        }),
      );
      vi.spyOn(loader, 'loadFirst').mockImplementation(
        () =>
          new Promise((resolve) => setTimeout(() => resolve(FAKE_LOGO), 4_000)),
      );
      const pending = extract();

      await vi.advanceTimersByTimeAsync(34_000);
      completeCharge({
        outcome: ExtractionQuotaChargeOutcome.CHARGED,
        quota: QUOTA_AFTER_CHARGE,
        receipt: RECEIPT,
      });
      await flush();
      await vi.advanceTimersByTimeAsync(4_000);

      await expect(pending).resolves.toMatchObject({
        draft: DRAFT,
        logoKey: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
      });
    });

    it('returns the draft and logs a success when the client leaves during the logo step', async () => {
      vi.spyOn(loader, 'loadFirst').mockReturnValue(
        new Promise<never>(() => undefined),
      );
      const controller = new AbortController();
      const pending = extract({ url: LINK }, controller.signal);
      await flush();

      controller.abort(new ClientDisconnectedError());

      await expect(pending).resolves.toMatchObject({ logoKey: null });
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          result: ExtractionLogResult.SUCCESS,
          logoResult: 'failed',
        }),
      );
      expect(quota.refundOf).not.toHaveBeenCalled();
    });

    it('does not run the logo step when the extraction fails', async () => {
      reader.respondWith(buildVacancyPage({ text: 'Short page.' }));
      const configured = vi.spyOn(storage, 'isConfigured');

      await expect(extract()).rejects.toBeInstanceOf(
        VacancyNotRecognizedException,
      );

      expect(configured).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ logoResult: null }),
      );
    });
  });
});
