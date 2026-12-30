import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import { LogoDraftStore } from '@/company-logos/logo-draft.store.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const ALICE_ID = 'user-alice';
const BOB_ID = 'user-bob';
/** A draft id that no stage call returned. */
const UNKNOWN_DRAFT_ID = '00000000-0000-4000-8000-000000000000';
/** 24 hours in seconds, the lifetime of a draft. */
const DRAFT_LIFETIME_SECONDS = 86_400;

/** All 256 byte values, so the bytes are not valid UTF-8 and any text conversion would change them. */
const BINARY_IMAGE = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

describe('LogoDraftStore with Redis (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;
  let store: LogoDraftStore;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
    store = app.get(LogoDraftStore);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns the staged bytes unchanged', async () => {
    const draftId = await store.stage(ALICE_ID, BINARY_IMAGE);

    const found = await store.find(ALICE_ID, draftId);

    expect(found?.equals(BINARY_IMAGE)).toBe(true);
  });

  it('returns the same bytes when a draft is read twice', async () => {
    const draftId = await store.stage(ALICE_ID, BINARY_IMAGE);

    await store.find(ALICE_ID, draftId);
    const second = await store.find(ALICE_ID, draftId);

    expect(second?.equals(BINARY_IMAGE)).toBe(true);
  });

  it('finds nothing when another user asks for the draft id', async () => {
    const draftId = await store.stage(ALICE_ID, BINARY_IMAGE);

    expect(await store.find(BOB_ID, draftId)).toBeNull();
  });

  it('finds nothing for a draft id that was never staged', async () => {
    expect(await store.find(ALICE_ID, UNKNOWN_DRAFT_ID)).toBeNull();
  });

  it('keeps the draft under the user id and the draft id for 24 hours', async () => {
    const draftId = await store.stage(ALICE_ID, BINARY_IMAGE);
    const key = `logo-draft:v1:${ALICE_ID}:${draftId}`;

    expect(await redis.exists(key)).toBe(1);
    expect(await redis.ttl(key)).toBe(DRAFT_LIFETIME_SECONDS);
  });
});
