import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { UsersService } from '@/users/users.service.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
} from './builders/application.builder.js';
import { ArrivalBarrier } from './utils/arrival-barrier.js';
import { createTestApp } from './utils/create-test-app.js';
import { type RegisteredUser, registerUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const APPLICATIONS_PATH = `/${API_PREFIX}/v${API_VERSION}/${APPLICATIONS_ROUTE}`;
const OWNER_EMAIL = 'jane.doe@example.com';
const OTHER_EMAIL = 'john.roe@example.com';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const VALIDATION_ERROR_TYPE =
  'https://job-tracker.example/errors/validation-error';
const UNAUTHENTICATED_TYPE =
  'https://job-tracker.example/errors/unauthenticated';
const APPLICATION_NOT_FOUND_TYPE =
  'https://job-tracker.example/errors/application-not-found';
/** A well-formed id that no application has. */
const MISSING_APPLICATION_ID = '00000000-0000-4000-8000-000000000001';
/** A path segment that is not a UUID. */
const MALFORMED_ID = 'not-a-uuid';
/** A moment well before any test runs, written into `updated_at` before a PATCH. */
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
/** Creates sent at once into one column in the concurrency test. */
const CONCURRENT_CREATES = 5;
/** A user id smuggled into the body; it must neither be accepted nor echoed. */
const SMUGGLED_USER_ID = '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c';
/** A script link smuggled into the body; it must neither be accepted nor echoed. */
const SCRIPT_URL = 'javascript:alert(document.cookie)';

/** The smallest valid create body. */
const MINIMAL_BODY = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/** A problem document without its per-request members, for comparing two responses. */
function withoutOccurrence(
  body: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key]) => key !== 'instance' && key !== 'requestId',
    ),
  );
}

describe('applications endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let owner: RegisteredUser;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    owner = await registerUser(app, OWNER_EMAIL);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Sends `POST /applications` as the given user. */
  function create(user: RegisteredUser, body: object): request.Test {
    return request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Sends `GET /applications/:id` as the given user. */
  function get(user: RegisteredUser, id: string): request.Test {
    return request(app.getHttpServer())
      .get(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Sends `PATCH /applications/:id` as the given user. */
  function patch(user: RegisteredUser, id: string, body: object): request.Test {
    return request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Creates an application through the API and returns its id. */
  async function createdId(
    user: RegisteredUser,
    body: object = MINIMAL_BODY,
  ): Promise<string> {
    const response = await create(user, body);
    return String(response.body.id);
  }

  /**
   * Holds every board lock attempt until all concurrent creates have arrived, so they
   * reach the lock together. The barrier sits before the real lock: placed after it,
   * the first request would hold the lock while waiting for the others, which cannot
   * get past the lock to arrive, and the test would deadlock.
   */
  function holdBoardLocksUntilAllArrive(): void {
    const users = app.get(UsersService);
    const lockForBoardChange = users.lockForBoardChange.bind(users);
    const barrier = new ArrivalBarrier(CONCURRENT_CREATES);
    vi.spyOn(users, 'lockForBoardChange').mockImplementation(
      async (manager, userId) => {
        await barrier.arrive();
        return lockForBoardChange(manager, userId);
      },
    );
  }

  describe('POST /applications', () => {
    it('creates an application and returns it without the owner id', async () => {
      const body = {
        ...MINIMAL_BODY,
        vacancyUrl: APPLICATION_VACANCY_URL,
        nextStepAt: '2026-11-20T14:00:00+01:00',
        nextStepLabel: 'Technical interview',
        notes: 'Referred by a former colleague.',
      };

      const response = await create(owner, body);

      expect(response.status).toBe(201);
      expect(response.body).toStrictEqual({
        id: expect.stringMatching(UUID_PATTERN),
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        vacancyUrl: APPLICATION_VACANCY_URL,
        status: ApplicationStatus.WISHLIST,
        boardOrder: 0,
        nextStepAt: '2026-11-20T13:00:00.000Z',
        nextStepLabel: 'Technical interview',
        notes: 'Referred by a former colleague.',
        createdAt: expect.stringMatching(ISO_DATE_PATTERN),
        updatedAt: expect.stringMatching(ISO_DATE_PATTERN),
      });
    });

    it('returns null for the optional fields that were not sent', async () => {
      const response = await create(owner, MINIMAL_BODY);

      expect(response.body).toMatchObject({
        vacancyUrl: null,
        nextStepAt: null,
        nextStepLabel: null,
        notes: null,
      });
    });

    it('stores trimmed company and role', async () => {
      const response = await create(owner, {
        company: `  ${APPLICATION_COMPANY} `,
        role: ` ${APPLICATION_ROLE}  `,
      });

      expect(response.body).toMatchObject({
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
      });
    });

    it('appends a second application to the end of the same column', async () => {
      await create(owner, MINIMAL_BODY);

      const response = await create(owner, MINIMAL_BODY);

      expect(response.body.boardOrder).toBe(1);
    });

    it('starts another column at position 0', async () => {
      await create(owner, MINIMAL_BODY);

      const response = await create(owner, {
        ...MINIMAL_BODY,
        status: ApplicationStatus.APPLIED,
      });

      expect(response.body).toMatchObject({
        status: ApplicationStatus.APPLIED,
        boardOrder: 0,
      });
    });

    it('ignores the cards of other users when choosing the position', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      await create(other, MINIMAL_BODY);

      const response = await create(owner, MINIMAL_BODY);

      expect(response.body.boardOrder).toBe(0);
    });

    it('writes the first status history entry from null to the status', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        status: ApplicationStatus.INTERVIEW,
      });

      const history = await app
        .get(DataSource)
        .getRepository(StatusHistoryEntry)
        .findBy({ applicationId: String(response.body.id) });
      expect(history).toEqual([
        expect.objectContaining({
          fromStatus: null,
          toStatus: ApplicationStatus.INTERVIEW,
        }),
      ]);
    });

    it('rejects a request without an access token with 401', async () => {
      const response = await request(app.getHttpServer())
        .post(APPLICATIONS_PATH)
        .send(MINIMAL_BODY);

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('rejects a userId in the body with 400 and does not echo it', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        userId: SMUGGLED_USER_ID,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/userId' }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain(SMUGGLED_USER_ID);
    });

    it('rejects a boardOrder in the body with 400', async () => {
      const response = await create(owner, { ...MINIMAL_BODY, boardOrder: 0 });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/boardOrder' }),
      ]);
    });

    it('rejects a javascript: vacancy link with 400 and does not echo it', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        vacancyUrl: SCRIPT_URL,
      });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/vacancyUrl' }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain(SCRIPT_URL);
    });

    it('gives concurrent creates in one column distinct consecutive positions', async () => {
      holdBoardLocksUntilAllArrive();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENT_CREATES }, () =>
          create(owner, MINIMAL_BODY),
        ),
      );

      expect(responses.map((response) => response.status)).toEqual([
        201, 201, 201, 201, 201,
      ]);
      expect(
        responses
          .map((response) => Number(response.body.boardOrder))
          .toSorted((a, b) => a - b),
      ).toEqual([0, 1, 2, 3, 4]);
    });
  });

  describe('GET /applications/:id', () => {
    it('returns the application of the caller', async () => {
      const created = await create(owner, {
        ...MINIMAL_BODY,
        vacancyUrl: APPLICATION_VACANCY_URL,
      });

      const response = await get(owner, String(created.body.id));

      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual(created.body);
    });

    it('returns 404 for an application of another user, the same as for a missing one', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignId = await createdId(other);

      const foreign = await get(owner, foreignId);

      const missing = await get(owner, MISSING_APPLICATION_ID);
      expect(foreign.status).toBe(404);
      expect(foreign.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(withoutOccurrence(foreign.body)).toStrictEqual(
        withoutOccurrence(missing.body),
      );
    });

    it('rejects a malformed id with 400', async () => {
      const response = await get(owner, MALFORMED_ID);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('rejects a request without an access token with 401', async () => {
      const id = await createdId(owner);

      const response = await request(app.getHttpServer()).get(
        `${APPLICATIONS_PATH}/${id}`,
      );

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });
  });

  describe('PATCH /applications/:id', () => {
    it('changes the fields in the body and keeps the others', async () => {
      const id = await createdId(owner, {
        ...MINIMAL_BODY,
        notes: 'First call went well.',
      });

      const response = await patch(owner, id, {
        company: 'Globex',
        nextStepAt: '2026-12-01T09:30:00Z',
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id,
        company: 'Globex',
        role: APPLICATION_ROLE,
        nextStepAt: '2026-12-01T09:30:00.000Z',
        notes: 'First call went well.',
        status: ApplicationStatus.WISHLIST,
        boardOrder: 0,
      });
    });

    it('moves updatedAt forward', async () => {
      const id = await createdId(owner);
      await app
        .get(DataSource)
        .query('UPDATE "applications" SET "updated_at" = $1 WHERE "id" = $2', [
          LONG_AGO,
          id,
        ]);

      const response = await patch(owner, id, { role: 'Staff Engineer' });

      expect(
        new Date(String(response.body.updatedAt)).getTime(),
      ).toBeGreaterThan(LONG_AGO.getTime());
    });

    it('clears notes when null is sent', async () => {
      const id = await createdId(owner, {
        ...MINIMAL_BODY,
        notes: 'Old note.',
      });

      const response = await patch(owner, id, { notes: null });

      expect(response.status).toBe(200);
      expect(response.body.notes).toBeNull();
    });

    it('returns the application unchanged for an empty body', async () => {
      const created = await create(owner, MINIMAL_BODY);

      const response = await patch(owner, String(created.body.id), {});

      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual(created.body);
    });

    it.each([
      ['company', { company: null }],
      ['status', { status: ApplicationStatus.OFFER }],
      ['boardOrder', { boardOrder: 3 }],
    ])('rejects %s in the body with 400', async (field, body) => {
      const id = await createdId(owner);

      const response = await patch(owner, id, body);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toContainEqual(
        expect.objectContaining({ pointer: `#/${field}` }),
      );
    });

    it('returns 404 for an application of another user and leaves it unchanged', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignId = await createdId(other);

      const response = await patch(owner, foreignId, { company: 'Hijacked' });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      const stored = await app
        .get(DataSource)
        .getRepository(Application)
        .findOneByOrFail({ id: foreignId });
      expect(stored.company).toBe(APPLICATION_COMPANY);
    });

    it('rejects a malformed id with 400', async () => {
      const response = await patch(owner, MALFORMED_ID, { company: 'Globex' });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('rejects a request without an access token with 401', async () => {
      const id = await createdId(owner);

      const response = await request(app.getHttpServer())
        .patch(`${APPLICATIONS_PATH}/${id}`)
        .send({ company: 'Globex' });

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });
  });
});
