import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import request from 'supertest';
import sharp from 'sharp';
import { API_PREFIX, API_VERSION, REDIS_CLIENT } from '@/common/constants.js';
import { LlmClient } from '@/llm/llm-client.js';
import { CompanyLogoLoader } from '@/vacancy-extraction/page/company-logo-loader.js';
import { VacancyPageReader } from '@/vacancy-extraction/page/vacancy-page-reader.js';
import { ExtractionQuotaService } from '@/vacancy-extraction/quota/extraction-quota.service.js';
import { DEFAULT_EXTRACTION_QUOTA_LIMITS } from '@/vacancy-extraction/quota/extraction-quota.constants.js';
import {
  buildJobPosting,
  buildVacancyPage,
} from './builders/vacancy-page.builder.js';
import { FakeLlmClient } from './doubles/fake-llm-client.js';
import { FakeVacancyPageReader } from './doubles/fake-vacancy-page-reader.js';
import { createTestApp } from './utils/create-test-app.js';
import { registerUser, type RegisteredUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const EXTRACT_PATH = `/${API_PREFIX}/v${API_VERSION}/applications/extract`;
const LINK = 'https://jobs.example.com/backend-developer';
const LOGO_LINK = 'https://cdn.example.com/acme-logo.png';
const DATA_URL_PREFIX = 'data:image/webp;base64,';
const USER_LIMIT = DEFAULT_EXTRACTION_QUOTA_LIMITS.perUserPerDay;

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
const USAGE = { inputTokens: 1200, outputTokens: 90 };

/** Starts an app whose model, page reader and logo loader are the given doubles. */
async function startApp(
  model: FakeLlmClient,
  pageReader: FakeVacancyPageReader,
  logoLoader: { load: (link: string, signal: AbortSignal) => Promise<unknown> },
): Promise<NestExpressApplication> {
  return createTestApp({
    override: (builder) =>
      builder
        .overrideProvider(LlmClient)
        .useValue(model)
        .overrideProvider(VacancyPageReader)
        .useValue(pageReader)
        .overrideProvider(CompanyLogoLoader)
        .useValue(logoLoader),
  });
}

describe('vacancy extraction with the company logo (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;
  let llm: FakeLlmClient;
  let reader: FakeVacancyPageReader;
  let loadLogo: ReturnType<
    typeof vi.fn<(link: string) => Promise<Buffer | null>>
  >;
  let quota: ExtractionQuotaService;
  let alice: RegisteredUser;
  let png: Buffer;

  /** POST /applications/extract as the given user. */
  function postExtract(user: RegisteredUser) {
    return request(app.getHttpServer())
      .post(EXTRACT_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ url: LINK });
  }

  /** Makes the page declare a posting with the given logo link and employer name. */
  function pageWithPosting(companyName: string | null): void {
    reader.respondWith(
      buildVacancyPage({
        jobPosting: buildJobPosting({ companyName, logoLink: LOGO_LINK }),
      }),
    );
  }

  beforeAll(async () => {
    png = await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#ff0000' },
    })
      .png()
      .toBuffer();
    llm = new FakeLlmClient();
    reader = new FakeVacancyPageReader();
    loadLogo = vi.fn<(link: string) => Promise<Buffer | null>>();
    app = await startApp(llm, reader, { load: loadLogo });
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
    quota = app.get(ExtractionQuotaService);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    reader.reset();
    loadLogo.mockReset();
    loadLogo.mockResolvedValue(png);
    alice = await registerUser(app, 'alice.logo@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers the logo as a WebP data URL and keeps the draft in Redis under the user', async () => {
    pageWithPosting('Acme Oy');
    llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

    const response = await postExtract(alice);

    expect(response.status).toBe(200);
    expect(loadLogo).toHaveBeenCalledWith(LOGO_LINK, expect.any(AbortSignal));
    const { draftId, dataUrl } = response.body.logo;
    expect(dataUrl.startsWith(DATA_URL_PREFIX)).toBe(true);
    const image = Buffer.from(dataUrl.slice(DATA_URL_PREFIX.length), 'base64');
    expect((await sharp(image).metadata()).format).toBe('webp');
    expect(
      await redis.getBuffer(`logo-draft:v1:${alice.userId}:${draftId}`),
    ).toEqual(image);
  });

  it('answers a null logo and stores nothing when the logo belongs to a recruiting agency', async () => {
    pageWithPosting('Recruit Agency Oy');
    llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

    const response = await postExtract(alice);

    expect(response.status).toBe(200);
    expect(response.body.logo).toBeNull();
    expect(response.body.company).toBe('Acme Oy');
    expect(await redis.keys('logo-draft:*')).toEqual([]);
  });

  it('answers a null logo without a download when the posting names no logo link', async () => {
    reader.respondWith(
      buildVacancyPage({
        jobPosting: buildJobPosting({ companyName: 'Acme Oy', logoLink: null }),
      }),
    );
    llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

    const response = await postExtract(alice);

    expect(response.status).toBe(200);
    expect(response.body.logo).toBeNull();
    expect(loadLogo).not.toHaveBeenCalled();
  });

  it('answers 200 with a null logo and one spent attempt when the logo download fails', async () => {
    pageWithPosting('Acme Oy');
    loadLogo.mockRejectedValue(new Error('download failed'));
    llm.queue({ content: VACANCY_ANSWER, usage: USAGE });

    const response = await postExtract(alice);

    expect(response.status).toBe(200);
    expect(response.body.logo).toBeNull();
    expect(response.body.quota.remaining).toBe(USER_LIMIT - 1);
    expect(await quota.getAvailability(alice.userId)).toMatchObject({
      quota: { remaining: USER_LIMIT - 1 },
    });
  });
});
