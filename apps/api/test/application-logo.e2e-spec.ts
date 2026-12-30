import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { BOARD_ROUTE } from '@/board/board.constants.js';
import {
  API_PREFIX,
  API_VERSION,
  HEALTH_PATH,
  REDIS_CLIENT,
} from '@/common/constants.js';
import { LogoDraftStore } from '@/company-logos/logo-draft.store.js';
import { LogoStorage } from '@/company-logos/logo-storage.js';
import { LogoStorageSettingsReader } from '@/company-logos/logo-storage-settings.reader.js';
import { S3LogoStorage } from '@/company-logos/s3-logo-storage.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
} from './builders/application.builder.js';
import { LOGO_IMAGE, LOGO_KEY } from './builders/logo.builder.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';
import { type RegisteredUser, registerUser } from './utils/test-users.js';

const APPLICATIONS_PATH = `/${API_PREFIX}/v${API_VERSION}/${APPLICATIONS_ROUTE}`;
const BOARD_PATH = `/${API_PREFIX}/v${API_VERSION}/${BOARD_ROUTE}`;
const OWNER_EMAIL = 'jane.doe@example.com';
const OTHER_EMAIL = 'john.roe@example.com';
const VALIDATION_ERROR_TYPE =
  'https://job-tracker.example/errors/validation-error';
const APPLICATION_NOT_FOUND_TYPE =
  'https://job-tracker.example/errors/application-not-found';
/** A well-formed draft id that no stage call returned. */
const UNKNOWN_DRAFT_ID = '00000000-0000-4000-8000-000000000002';
/** A draft id that is not a UUID. */
const MALFORMED_DRAFT_ID = 'not-a-uuid';
/** A well-formed id that no application has. */
const MISSING_APPLICATION_ID = '00000000-0000-4000-8000-000000000001';
/** Public address of `LOGO_KEY` in this suite: storage is on and `S3_PUBLIC_URL` is set (vitest.config.e2e.ts). */
const LOGO_URL = `${String(process.env.S3_PUBLIC_URL)}/${LOGO_KEY}.webp`;
/** A closed local port: nothing listens there, so every connection is refused. */
const UNREACHABLE_STORAGE_ENDPOINT = 'http://127.0.0.1:1';
/** A logo address sent in a body; only `null` is accepted there. */
const SMUGGLED_LOGO_URL = 'https://storage.example.test/company-logos/x.webp';

/** The smallest valid create body. */
const MINIMAL_BODY = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/**
 * Application logos end to end: a draft from the vacancy autofill is attached on create, and
 * `PATCH` removes or clears it. The uploads go to the local SeaweedFS of the e2e stack, and the
 * logo object is deleted after the suite. Only the logo object of `LOGO_KEY` is created here.
 */
describe('application logos (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let owner: RegisteredUser;
  let drafts: LogoDraftStore;
  let storage: LogoStorage;
  let redis: Redis;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    drafts = app.get(LogoDraftStore);
    storage = app.get(LogoStorage);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    owner = await registerUser(app, OWNER_EMAIL);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await deleteUploadedLogo();
    await app.close();
  });

  /** Deletes the logo object that the uploads of this suite write. */
  async function deleteUploadedLogo(): Promise<void> {
    const settings = app.get(LogoStorageSettingsReader).read();
    if (settings === undefined) {
      throw new Error(
        'logo storage settings are missing in the e2e environment',
      );
    }
    const client = new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
    });
    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: settings.bucket,
          Key: `${LOGO_KEY}.webp`,
        }),
      );
    } finally {
      client.destroy();
    }
  }

  /** Sends `POST /applications` as the given user. */
  function create(user: RegisteredUser, body: object): request.Test {
    return request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Sends `PATCH /applications/:id` as the given user. */
  function patch(user: RegisteredUser, id: string, body: object): request.Test {
    return request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Sends `GET /applications/:id` as the given user. */
  function get(user: RegisteredUser, id: string): request.Test {
    return request(app.getHttpServer())
      .get(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Stages the logo of a vacancy draft in Redis for the user and returns its draft id. */
  function stageLogo(user: RegisteredUser): Promise<string> {
    return drafts.stage(user.userId, LOGO_IMAGE);
  }

  /** Creates an application of the user with the logo of a new draft; returns its id. */
  async function createWithLogo(
    user: RegisteredUser,
    company = APPLICATION_COMPANY,
  ): Promise<string> {
    const logoDraftId = await stageLogo(user);
    const response = await create(user, {
      ...MINIMAL_BODY,
      company,
      logoDraftId,
    });
    if (response.status !== 201) {
      throw new Error(`application creation failed with ${response.status}`);
    }
    return String(response.body.id);
  }

  /** The stored logo key of an application, read straight from the database. */
  async function storedLogoKey(id: string): Promise<string | null> {
    const stored = await app
      .get(DataSource)
      .getRepository(Application)
      .findOneByOrFail({ id });
    return stored.logoKey;
  }

  /** The `logoUrl` of one card on the board of the user; `undefined` when the card is missing. */
  async function boardLogoUrl(
    user: RegisteredUser,
    id: string,
  ): Promise<string | null | undefined> {
    const response = await request(app.getHttpServer())
      .get(BOARD_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`);
    const cards: { id: string; logoUrl: string | null }[] =
      response.body.columns.flatMap(
        (column: { cards: { id: string; logoUrl: string | null }[] }) =>
          column.cards,
      );
    return cards.find((card) => card.id === id)?.logoUrl;
  }

  describe('POST /applications with a logo draft', () => {
    it('saves the logo of the draft and returns its public address', async () => {
      const logoDraftId = await stageLogo(owner);

      const response = await create(owner, { ...MINIMAL_BODY, logoDraftId });

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBe(LOGO_URL);
      expect(await storedLogoKey(String(response.body.id))).toBe(LOGO_KEY);
    });

    it('returns the same logo address in the detail and on the board', async () => {
      const id = await createWithLogo(owner);

      const detail = await get(owner, id);

      expect(detail.body.logoUrl).toBe(LOGO_URL);
      expect(await boardLogoUrl(owner, id)).toBe(LOGO_URL);
    });

    it('serves the saved file without credentials as image/webp', async () => {
      await createWithLogo(owner);

      const response = await fetch(LOGO_URL);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/webp');
      expect(Buffer.from(await response.arrayBuffer())).toEqual(LOGO_IMAGE);
    });

    it('gives two applications with the same image one stored key', async () => {
      const first = await createWithLogo(owner, 'Acme Corp');
      const second = await createWithLogo(owner, 'Globex');

      expect(await storedLogoKey(first)).toBe(LOGO_KEY);
      expect(await storedLogoKey(second)).toBe(LOGO_KEY);
    });

    it('saves without a logo when the draft belongs to another user', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const logoDraftId = await stageLogo(other);

      const response = await create(owner, { ...MINIMAL_BODY, logoDraftId });

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(String(response.body.id))).toBeNull();
    });

    it('saves without a logo when the draft is unknown', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        logoDraftId: UNKNOWN_DRAFT_ID,
      });

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(String(response.body.id))).toBeNull();
    });

    it('saves without a logo when the draft has expired', async () => {
      const logoDraftId = await stageLogo(owner);
      // The draft lives 24 hours; deleting its key is the same state as an expired one.
      await redis.del(`logo-draft:v1:${owner.userId}:${logoDraftId}`);

      const response = await create(owner, { ...MINIMAL_BODY, logoDraftId });

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(String(response.body.id))).toBeNull();
    });

    it('uploads nothing when the body has no logoDraftId', async () => {
      const save = vi.spyOn(storage, 'save');

      const response = await create(owner, MINIMAL_BODY);

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBeNull();
      expect(save).not.toHaveBeenCalled();
    });

    it('rejects a malformed logoDraftId with 400 and creates nothing', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        logoDraftId: MALFORMED_DRAFT_ID,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/logoDraftId' }),
      ]);
      expect(
        await app
          .get(DataSource)
          .getRepository(Application)
          .countBy({ userId: owner.userId }),
      ).toBe(0);
    });
  });

  describe('PATCH /applications/:id with a logo', () => {
    it('removes the logo when logoUrl is null', async () => {
      const id = await createWithLogo(owner);

      const response = await patch(owner, id, { logoUrl: null });

      expect(response.status).toBe(200);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(id)).toBeNull();
      expect((await get(owner, id)).body.logoUrl).toBeNull();
    });

    it('refuses a logoUrl string with 400 and keeps the logo', async () => {
      const id = await createWithLogo(owner);

      const response = await patch(owner, id, { logoUrl: SMUGGLED_LOGO_URL });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({
          pointer: '#/logoUrl',
          detail: expect.stringContaining('null'),
        }),
      ]);
      expect(await storedLogoKey(id)).toBe(LOGO_KEY);
    });

    it('clears the logo when the company changes to another company', async () => {
      const id = await createWithLogo(owner, 'Acme Corp');

      const response = await patch(owner, id, { company: 'Globex' });

      expect(response.status).toBe(200);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(id)).toBeNull();
    });

    it('keeps the logo when the company only changes its legal form', async () => {
      const id = await createWithLogo(owner, 'Acme Oy');

      const response = await patch(owner, id, { company: 'Acme' });

      expect(response.status).toBe(200);
      expect(response.body.logoUrl).toBe(LOGO_URL);
      expect(await storedLogoKey(id)).toBe(LOGO_KEY);
    });

    it('returns 404 for an application of another user and keeps its logo', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignId = await createWithLogo(other);

      const renamed = await patch(owner, foreignId, { company: 'Hijacked' });
      const removed = await patch(owner, foreignId, { logoUrl: null });

      expect(renamed.status).toBe(404);
      expect(renamed.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(removed.status).toBe(404);
      expect(removed.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(await storedLogoKey(foreignId)).toBe(LOGO_KEY);
    });

    it('returns 404 for a missing application', async () => {
      const response = await patch(owner, MISSING_APPLICATION_ID, {
        logoUrl: null,
      });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
    });
  });

  describe('with a logo storage that cannot be reached', () => {
    let unreachableApp: NestExpressApplication;

    beforeAll(async () => {
      // A real S3 client on a closed port: every upload fails with a network error.
      const unreachable = new S3LogoStorage({
        endpoint: UNREACHABLE_STORAGE_ENDPOINT,
        region: String(process.env.S3_REGION),
        bucket: String(process.env.S3_BUCKET),
        publicUrl: String(process.env.S3_PUBLIC_URL),
        accessKeyId: String(process.env.S3_ACCESS_KEY_ID),
        secretAccessKey: String(process.env.S3_SECRET_ACCESS_KEY),
      });
      unreachableApp = await createTestApp({
        override: (builder) =>
          builder.overrideProvider(LogoStorage).useValue(unreachable),
      });
    });

    afterAll(async () => {
      await unreachableApp.close();
    });

    it('saves the application without a logo when the storage cannot be reached', async () => {
      const logoDraftId = await stageLogo(owner);

      const response = await request(unreachableApp.getHttpServer())
        .post(APPLICATIONS_PATH)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ ...MINIMAL_BODY, logoDraftId });

      expect(response.status).toBe(201);
      expect(response.body.logoUrl).toBeNull();
      expect(await storedLogoKey(String(response.body.id))).toBeNull();
    });

    it('answers GET /health with 200 when the storage cannot be reached', async () => {
      const response = await request(unreachableApp.getHttpServer()).get(
        HEALTH_PATH,
      );

      expect(response.status).toBe(200);
    });
  });
});
