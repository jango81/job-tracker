import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { API_PREFIX, API_VERSION, REDIS_CLIENT } from '@/common/constants.js';
import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClient } from '@/llm/llm-client.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import { LogoStorageErrorReason } from '@/logos/enums/logo-storage-error-reason.enum.js';
import { LogoStorageError } from '@/logos/logo-storage.error.js';
import { LogoStorage } from '@/logos/logo-storage.js';
import { LogoImageLoader } from '@/vacancy-extraction/logo/logo-image-loader.js';
import { ExtractionQuotaService } from '@/vacancy-extraction/quota/extraction-quota.service.js';
import { VacancyPageReader } from '@/vacancy-extraction/page/vacancy-page-reader.js';
import { VacancyPageUnavailableException } from '@/vacancy-extraction/exceptions/vacancy-page-unavailable.exception.js';
import { ExtractionAvailabilityStatus } from '@/vacancy-extraction/enums/extraction-availability-status.enum.js';
import { DEFAULT_EXTRACTION_QUOTA_LIMITS } from '@/vacancy-extraction/quota/extraction-quota.constants.js';
import {
  buildPageImage,
  buildVacancyPage,
} from './builders/vacancy-page.builder.js';
import { FakeLlmClient, HANG } from './doubles/fake-llm-client.js';
import { FakeLogoImageLoader } from './doubles/fake-logo-image-loader.js';
import { FakeLogoStorage } from './doubles/fake-logo-storage.js';
import { FakeVacancyPageReader } from './doubles/fake-vacancy-page-reader.js';
import { createTestApp } from './utils/create-test-app.js';
import { registerUser, type RegisteredUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const APPLICATIONS_PATH = `/${API_PREFIX}/v${API_VERSION}/applications`;
const EXTRACT_PATH = `${APPLICATIONS_PATH}/extract`;
const AVAILABILITY_PATH = `${APPLICATIONS_PATH}/extract/availability`;
const LINK = 'https://jobs.example.com/backend-developer';
const OTHER_LINK = 'https://dead.example.com/gone';

/** Daily attempts per user and per application, as the production constants. */
const USER_LIMIT = DEFAULT_EXTRACTION_QUOTA_LIMITS.perUserPerDay;
const APPLICATION_LIMIT = DEFAULT_EXTRACTION_QUOTA_LIMITS.perApplicationPerDay;
/** Requests per minute per client IP on the extraction POST. */
const MINUTE_LIMIT = 5;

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
const USAGE = { inputTokens: 1200, outputTokens: 90 };
const RESETS_AT_PATTERN = /^\d{4}-\d{2}-\d{2}T00:00:00Z$/;

/** A page whose image names the company of `VACANCY_ANSWER`. */
const PAGE_WITH_LOGO = buildVacancyPage({
  images: [buildPageImage({ src: '/acme-logo.png' })],
});

/**
 * Starts an app whose model and page reader are the given doubles. Logo storage and downloads
 * are always doubles, so nothing reaches the network or a real storage.
 */
async function startApp(
  model: FakeLlmClient,
  pageReader: FakeVacancyPageReader,
  logoStorage: FakeLogoStorage = new FakeLogoStorage(),
): Promise<NestExpressApplication> {
  return createTestApp({
    override: (builder) =>
      builder
        .overrideProvider(LlmClient)
        .useValue(model)
        .overrideProvider(VacancyPageReader)
        .useValue(pageReader)
        .overrideProvider(LogoStorage)
        .useValue(logoStorage)
        .overrideProvider(LogoImageLoader)
        .useValue(new FakeLogoImageLoader()),
  });
}

/**
 * Asymmetric matcher for a string that must match `pattern`. Vitest types it as `any`, so it
 * is narrowed here once instead of at every use.
 */
function matching(pattern: RegExp): string {
  return expect.stringMatching(pattern) as string;
}

/** Problem body without the per-occurrence members, for comparing two errors. */
function withoutOccurrence(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const { instance: _instance, requestId: _requestId, ...rest } = body;
  return rest;
}

describe('vacancy extraction endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;
  let llm: FakeLlmClient;
  let reader: FakeVacancyPageReader;
  let logoStorage: FakeLogoStorage;
  let quota: ExtractionQuotaService;
  let alice: RegisteredUser;
  let bob: RegisteredUser;

  /** POST /applications/extract as the given user. */
  function postExtract(
    user: RegisteredUser,
    body: Record<string, unknown> = { url: LINK },
  ) {
    return request(app.getHttpServer())
      .post(EXTRACT_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** POST /applications as the given user, with the given logo key. */
  function postApplication(user: RegisteredUser, logoKey: string) {
    return request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ company: 'Acme Oy', role: 'Backend Developer', logoKey });
  }

  /** GET /applications/extract/availability as the given user. */
  function getAvailability(user: RegisteredUser) {
    return request(app.getHttpServer())
      .get(AVAILABILITY_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Charges `count` attempts to a user directly, to reach a limit without many requests. */
  async function chargeAttempts(userId: string, count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
      await quota.charge(userId);
    }
  }

  /** Number of rows in the applications table. */
  async function applicationRows(): Promise<number> {
    const rows: { count: number }[] = await app
      .get(DataSource)
      .query('SELECT COUNT(*)::int AS count FROM applications');
    return rows[0]?.count ?? -1;
  }

  beforeAll(async () => {
    llm = new FakeLlmClient();
    reader = new FakeVacancyPageReader();
    logoStorage = new FakeLogoStorage();
    app = await startApp(llm, reader, logoStorage);
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
    quota = app.get(ExtractionQuotaService);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    reader.reset();
    logoStorage.reset();
    alice = await registerUser(app, 'alice.extract@example.com');
    bob = await registerUser(app, 'bob.extract@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /applications/extract', () => {
    it('answers 200 with the draft and the quota, and saves no application', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      const rowsBefore = await applicationRows();

      const response = await postExtract(alice);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        company: 'Acme Oy',
        role: 'Backend Developer',
        notes: '**Location:** Helsinki, hybrid work.',
        notesShortened: false,
        logoKey: null,
        quota: {
          limit: USER_LIMIT,
          remaining: USER_LIMIT - 1,
          resetsAt: matching(RESETS_AT_PATTERN),
        },
      });
      expect(await applicationRows()).toBe(rowsBefore);
    });

    it('answers the key of a stored logo and claims it for the user for a limited time', async () => {
      reader.respondWith(PAGE_WITH_LOGO);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      const response = await postExtract(alice);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        logoKey: matching(/^[0-9a-f]{64}$/),
      });
      const claim = `logo:claim:v1:${alice.userId}:${String(response.body.logoKey)}`;
      expect(await redis.exists(claim)).toBe(1);
      expect(await redis.ttl(claim)).toBeGreaterThan(0);
    });

    it('attaches the returned logo key to the application the same user creates', async () => {
      reader.respondWith(PAGE_WITH_LOGO);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      const logoKey = String((await postExtract(alice)).body.logoKey);

      const response = await postApplication(alice, logoKey);

      expect(response.status).toBe(201);
      expect(logoKey).toMatch(/^[0-9a-f]{64}$/);
      expect(response.body).toMatchObject({ logoKey });
    });

    it('saves the application without a logo when another user sends the returned key', async () => {
      reader.respondWith(PAGE_WITH_LOGO);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      const logoKey = String((await postExtract(alice)).body.logoKey);

      const response = await postApplication(bob, logoKey);

      expect(logoKey).toMatch(/^[0-9a-f]{64}$/);
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ logoKey: null });
    });

    it('keeps the draft and the quota and answers logoKey null when the logo cannot be stored', async () => {
      reader.respondWith(PAGE_WITH_LOGO);
      logoStorage.failWith(
        new LogoStorageError(LogoStorageErrorReason.HTTP_STATUS, 500),
      );
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      const response = await postExtract(alice);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        company: 'Acme Oy',
        role: 'Backend Developer',
        logoKey: null,
        quota: { remaining: USER_LIMIT - 1 },
      });
      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT - 1,
      );
    });

    it('answers notesShortened true when the answer is too long for the notes', async () => {
      llm.queue({
        content: {
          ...VACANCY_ANSWER,
          notes: { ...VACANCY_ANSWER.notes, location: 'word '.repeat(400) },
        },
        usage: USAGE,
      });

      const response = await postExtract(alice);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ notesShortened: true });
    });

    it('asks the model for English notes when no language is sent', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      await postExtract(alice);

      expect(JSON.stringify(llm.requests.at(-1)?.messages)).toContain(
        'English',
      );
    });

    it('accepts language en and asks the model for English notes', async () => {
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

      const response = await postExtract(alice, { url: LINK, language: 'en' });

      expect(response.status).toBe(200);
      expect(JSON.stringify(llm.requests.at(-1)?.messages)).toContain(
        'English',
      );
    });

    it('rejects an unsupported language with 400 validation-error', async () => {
      const response = await postExtract(alice, { url: LINK, language: 'fi' });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        type: matching(/\/validation-error$/),
      });
    });

    it('rejects a link that is not a web link with 400 validation-error', async () => {
      const response = await postExtract(alice, { url: 'not a link' });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        type: matching(/\/validation-error$/),
      });
    });

    it('rejects an extra field with 400 validation-error', async () => {
      const response = await postExtract(alice, {
        url: LINK,
        userId: 'someone-else',
      });

      expect(response.status).toBe(400);
    });

    it('answers 401 without a token and charges nothing', async () => {
      const response = await request(app.getHttpServer())
        .post(EXTRACT_PATH)
        .send({ url: LINK });

      expect(response.status).toBe(401);
      expect(await quota.getAvailability(alice.userId)).toMatchObject({
        quota: { remaining: USER_LIMIT },
      });
    });

    it('answers 422 vacancy-not-recognized when the model finds no vacancy, and the attempt stays spent', async () => {
      llm.queue({ content: EMPTY_ANSWER, usage: USAGE });

      const response = await postExtract(alice);

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({
        type: matching(/\/vacancy-not-recognized$/),
        status: 422,
      });
      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT - 1,
      );
    });

    it('answers 422 vacancy-page-unavailable with the same body for every unreadable link', async () => {
      reader.respondWith(new VacancyPageUnavailableException());

      const first = await postExtract(alice, { url: LINK });
      const second = await postExtract(alice, { url: OTHER_LINK });

      expect(first.status).toBe(422);
      expect(first.body).toMatchObject({
        type: matching(/\/vacancy-page-unavailable$/),
      });
      expect(withoutOccurrence(second.body)).toEqual(
        withoutOccurrence(first.body),
      );
    });

    it('answers 429 rate-limited with Retry-After when the user used up the day, and another user still works', async () => {
      await chargeAttempts(alice.userId, USER_LIMIT);

      const refused = await postExtract(alice);
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      const other = await postExtract(bob);

      expect(refused.status).toBe(429);
      expect(refused.body).toMatchObject({
        type: matching(/\/rate-limited$/),
      });
      expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
      expect(other.status).toBe(200);
    });

    it('answers 429 when the per-minute limit of the client is used up', async () => {
      for (let index = 0; index < MINUTE_LIMIT; index += 1) {
        llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
        await postExtract(alice);
      }

      const refused = await postExtract(alice);

      expect(refused.status).toBe(429);
      expect(refused.body).toMatchObject({
        type: matching(/\/rate-limited$/),
      });
    });

    it('answers 503 service-unavailable when the model call fails, and returns the attempt', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 500 }),
      );

      const response = await postExtract(alice);

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({
        type: matching(/\/service-unavailable$/),
      });
      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT,
      );
    });

    it('answers 503 when the application-wide daily limit is used up, and charges nothing to the user', async () => {
      for (let user = 0; user < APPLICATION_LIMIT / USER_LIMIT; user += 1) {
        await chargeAttempts(`synthetic-user-${user}`, USER_LIMIT);
      }

      const response = await postExtract(alice);

      expect(response.status).toBe(503);
      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT,
      );
    });

    it('answers 429 with a short Retry-After while the same user has an extraction running, and accepts the retry at once after the cancel', async () => {
      reader.respondWith(HANG);
      const pending = postExtract(alice);
      const finished = pending.then(
        () => undefined,
        () => undefined,
      );
      await vi.waitFor(() => {
        expect(reader.reads).toHaveLength(1);
      });

      const refused = await postExtract(alice);
      expect(reader.reads).toHaveLength(1);

      pending.abort();
      await finished;
      await vi.waitFor(() => {
        expect(reader.cancelledReads).toBe(1);
      });
      reader.respondWith(buildVacancyPage());
      llm.queue({ content: VACANCY_ANSWER, usage: USAGE });
      const retry = await postExtract(alice);

      expect(refused.status).toBe(429);
      expect(refused.headers['retry-after']).toBe('5');
      expect(refused.body).toMatchObject({
        type: matching(/\/rate-limited$/),
      });
      expect(retry.status).toBe(200);
    });

    it('answers no 500 and logs no error when the client disconnects during the page read', async () => {
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      reader.respondWith(HANG);
      const pending = postExtract(alice);
      const finished = pending.then(
        () => undefined,
        () => undefined,
      );
      await vi.waitFor(() => {
        expect(reader.reads).toHaveLength(1);
      });

      pending.abort();
      await finished;

      await vi.waitFor(() => {
        expect(reader.cancelledReads).toBe(1);
      });
      expect(logError).not.toHaveBeenCalled();
      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT,
      );
      vi.restoreAllMocks();
    });
  });

  describe('GET /applications/extract/availability', () => {
    it('answers available with the quota before any attempt', async () => {
      const response = await getAvailability(alice);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: ExtractionAvailabilityStatus.AVAILABLE,
        quota: {
          limit: USER_LIMIT,
          remaining: USER_LIMIT,
          resetsAt: matching(RESETS_AT_PATTERN),
        },
      });
    });

    it('answers available with remaining 0 when the user has no attempts left', async () => {
      await chargeAttempts(alice.userId, USER_LIMIT);

      const response = await getAvailability(alice);

      expect(response.body).toMatchObject({
        status: ExtractionAvailabilityStatus.AVAILABLE,
        quota: { remaining: 0 },
      });
    });

    it('answers unavailable-today when the application-wide limit is used up', async () => {
      for (let user = 0; user < APPLICATION_LIMIT / USER_LIMIT; user += 1) {
        await chargeAttempts(`synthetic-user-${user}`, USER_LIMIT);
      }

      const response = await getAvailability(alice);

      expect(response.body).toMatchObject({
        status: ExtractionAvailabilityStatus.UNAVAILABLE_TODAY,
        quota: { remaining: USER_LIMIT },
      });
    });

    it('answers 401 without a token', async () => {
      const response = await request(app.getHttpServer()).get(
        AVAILABILITY_PATH,
      );

      expect(response.status).toBe(401);
    });

    it('changes no counter when it is read', async () => {
      await getAvailability(alice);
      await getAvailability(alice);

      expect((await getAvailability(alice)).body.quota.remaining).toBe(
        USER_LIMIT,
      );
      expect(await redis.keys('extraction-quota*')).toEqual([]);
    });
  });
});

describe('vacancy extraction without a configured model (e2e)', () => {
  let app: NestExpressApplication;
  let user: RegisteredUser;

  beforeAll(async () => {
    class UnconfiguredLlmClient extends FakeLlmClient {
      override readonly isConfigured = false;
    }
    app = await startApp(
      new UnconfiguredLlmClient(),
      new FakeVacancyPageReader(),
    );
    user = await registerUser(app, 'disabled.extract@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers disabled with quota null on the availability route', async () => {
    const response = await request(app.getHttpServer())
      .get(AVAILABILITY_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: ExtractionAvailabilityStatus.DISABLED,
      quota: null,
    });
  });

  it('answers 503 service-unavailable on the extraction route', async () => {
    const response = await request(app.getHttpServer())
      .post(EXTRACT_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ url: LINK });

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      type: matching(/\/service-unavailable$/),
    });
  });
});
