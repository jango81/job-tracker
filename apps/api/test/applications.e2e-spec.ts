import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { LogoClaims } from '@/logos/logo-claims.js';
import { UsersService } from '@/users/users.service.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
  LOGO_KEY,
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
/** One create and one delete sent at once into one column. */
const CONCURRENT_CREATE_AND_DELETE = 2;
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

  /** Sends `DELETE /applications/:id` as the given user. */
  function remove(user: RegisteredUser, id: string): request.Test {
    return request(app.getHttpServer())
      .delete(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /**
   * Creates `count` cards in one column of the user and returns their ids. The creates
   * run one after another, so the ids come back in position order.
   */
  async function createColumn(
    user: RegisteredUser,
    count: number,
    status = ApplicationStatus.WISHLIST,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      // Sequential on purpose: each create must see the previous card.
      ids.push(await createdId(user, { ...MINIMAL_BODY, status }));
    }
    return ids;
  }

  /** The cards of one column of the user as stored, ordered by position. */
  async function storedColumn(
    userId: string,
    status = ApplicationStatus.WISHLIST,
  ): Promise<{ id: string; position: number }[]> {
    const rows = await app
      .get(DataSource)
      .getRepository(Application)
      .find({ where: { userId, status }, order: { position: 'ASC' } });
    return rows.map(({ id, position }) => ({ id, position }));
  }

  /** Adds a contact with the given name to an application and returns the response body. */
  async function createContact(
    user: RegisteredUser,
    applicationId: string,
    name: string,
  ): Promise<Record<string, unknown>> {
    const response = await request(app.getHttpServer())
      .post(`${APPLICATIONS_PATH}/${applicationId}/contacts`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ name });
    if (response.status !== 201) {
      throw new Error(`contact creation failed with ${response.status}`);
    }
    return response.body;
  }

  /** Creates an application through the API and returns its id. */
  async function createdId(
    user: RegisteredUser,
    body: object = MINIMAL_BODY,
  ): Promise<string> {
    const response = await create(user, body);
    return String(response.body.id);
  }

  /** Claims the test logo for the user, as their autofill would. */
  async function claimLogo(user: RegisteredUser): Promise<void> {
    expect(await app.get(LogoClaims).add(user.userId, LOGO_KEY)).toBe(true);
  }

  /** The stored logo key of an application. */
  async function storedLogoKey(id: string): Promise<string | null> {
    const stored = await app
      .get(DataSource)
      .getRepository(Application)
      .findOneByOrFail({ id });
    return stored.logoKey;
  }

  /**
   * Holds every board lock attempt until `parties` concurrent requests have arrived, so
   * they reach the lock together. The barrier sits before the real lock: placed after it,
   * the first request would hold the lock while waiting for the others, which cannot
   * get past the lock to arrive, and the test would deadlock.
   */
  function holdBoardLocksUntilAllArrive(parties: number): void {
    const users = app.get(UsersService);
    const lockForBoardChange = users.lockForBoardChange.bind(users);
    const barrier = new ArrivalBarrier(parties);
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
        position: 0,
        nextStepAt: '2026-11-20T13:00:00.000Z',
        nextStepLabel: 'Technical interview',
        notes: 'Referred by a former colleague.',
        logoKey: null,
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
        logoKey: null,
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

      expect(response.body.position).toBe(1);
    });

    it('starts another column at position 0', async () => {
      await create(owner, MINIMAL_BODY);

      const response = await create(owner, {
        ...MINIMAL_BODY,
        status: ApplicationStatus.APPLIED,
      });

      expect(response.body).toMatchObject({
        status: ApplicationStatus.APPLIED,
        position: 0,
      });
    });

    it('ignores the cards of other users when choosing the position', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      await create(other, MINIMAL_BODY);

      const response = await create(owner, MINIMAL_BODY);

      expect(response.body.position).toBe(0);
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

    it('rejects a position in the body with 400', async () => {
      const response = await create(owner, { ...MINIMAL_BODY, position: 0 });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/position' }),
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

    it('rejects an ISO 8601 week date as nextStepAt with 400', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        nextStepAt: '2026-W47-1T10:00:00Z',
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/nextStepAt' }),
      ]);
    });

    it('rejects a NUL character in company with 400, not 500', async () => {
      const response = await create(owner, {
        ...MINIMAL_BODY,
        company: 'Acme\u0000',
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/company' }),
      ]);
    });

    it('gives concurrent creates in one column distinct consecutive positions', async () => {
      holdBoardLocksUntilAllArrive(CONCURRENT_CREATES);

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
          .map((response) => Number(response.body.position))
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
      // Intended contract change (phase 8): the single-application view adds `contacts`.
      expect(response.body).toStrictEqual({ ...created.body, contacts: [] });
    });

    it('returns the contacts of the application in creation order', async () => {
      const id = await createdId(owner);
      const first = await createContact(owner, id, 'Jane Recruiter');
      const second = await createContact(owner, id, 'John Hiring');

      const response = await get(owner, id);

      expect(response.status).toBe(200);
      expect(response.body.contacts).toStrictEqual([first, second]);
    });

    it('returns only the contacts of this application', async () => {
      const id = await createdId(owner);
      const ownContact = await createContact(owner, id, 'Jane Recruiter');
      const otherApplicationId = await createdId(owner);
      await createContact(owner, otherApplicationId, 'John Hiring');
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createdId(other);
      await createContact(other, foreignApplicationId, 'Foreign Contact');

      const response = await get(owner, id);

      expect(response.body.contacts).toStrictEqual([ownContact]);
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

  describe('logo', () => {
    const BODY_WITH_LOGO = { ...MINIMAL_BODY, logoKey: LOGO_KEY };

    it('saves a logo the user has claimed and returns it on create and read', async () => {
      await claimLogo(owner);

      const created = await create(owner, BODY_WITH_LOGO);
      const read = await get(owner, String(created.body.id));

      expect(created.status).toBe(201);
      expect(created.body.logoKey).toBe(LOGO_KEY);
      expect(read.body.logoKey).toBe(LOGO_KEY);
    });

    it('saves no logo for a key claimed by another user', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      await claimLogo(other);

      const response = await create(owner, BODY_WITH_LOGO);

      expect(response.status).toBe(201);
      expect(response.body.logoKey).toBeNull();
      expect(await storedLogoKey(String(response.body.id))).toBeNull();
    });

    it('saves no logo for a key nobody claimed', async () => {
      const response = await create(owner, BODY_WITH_LOGO);

      expect(response.status).toBe(201);
      expect(response.body.logoKey).toBeNull();
    });

    it('rejects a malformed key with 400 without echoing it', async () => {
      const malformed = LOGO_KEY.toUpperCase();

      const response = await create(owner, {
        ...MINIMAL_BODY,
        logoKey: malformed,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/logoKey' }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain(malformed);
    });

    it('removes the logo when PATCH sends null', async () => {
      await claimLogo(owner);
      const id = await createdId(owner, BODY_WITH_LOGO);

      const response = await patch(owner, id, { logoKey: null });

      expect(response.status).toBe(200);
      expect(response.body.logoKey).toBeNull();
      expect(await storedLogoKey(id)).toBeNull();
    });

    it('rejects a key in PATCH with 400 and keeps the logo', async () => {
      await claimLogo(owner);
      const id = await createdId(owner, BODY_WITH_LOGO);

      const response = await patch(owner, id, { logoKey: LOGO_KEY });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/logoKey' }),
      ]);
      expect(await storedLogoKey(id)).toBe(LOGO_KEY);
    });

    it('answers 404 when removing the logo of another user and keeps it', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      await claimLogo(other);
      const foreignId = await createdId(other, BODY_WITH_LOGO);

      const response = await patch(owner, foreignId, { logoKey: null });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(await storedLogoKey(foreignId)).toBe(LOGO_KEY);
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
        position: 0,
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

    it('clears notes when an empty string is sent', async () => {
      const id = await createdId(owner, {
        ...MINIMAL_BODY,
        notes: 'Old note.',
      });

      const response = await patch(owner, id, { notes: '' });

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
      ['position', { position: 3 }],
    ])('rejects %s in the body with 400', async (field, body) => {
      const id = await createdId(owner);

      const response = await patch(owner, id, body);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toContainEqual(
        expect.objectContaining({ pointer: `#/${field}` }),
      );
    });

    it('rejects a userId in the body with 400 and keeps the owner', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const id = await createdId(owner);

      const response = await patch(owner, id, { userId: other.userId });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/userId' }),
      ]);
      expect(await storedColumn(owner.userId)).toEqual([{ id, position: 0 }]);
      expect(await storedColumn(other.userId)).toEqual([]);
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

  describe('DELETE /applications/:id', () => {
    it('deletes the application and returns 204 with an empty body', async () => {
      const id = await createdId(owner);

      const response = await remove(owner, id);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect((await get(owner, id)).status).toBe(404);
    });

    it('moves the cards below a deleted middle card up by one', async () => {
      const [first, middle, last] = await createColumn(owner, 3);

      await remove(owner, middle);

      expect(await storedColumn(owner.userId)).toEqual([
        { id: first, position: 0 },
        { id: last, position: 1 },
      ]);
    });

    it('leaves the other cards in place when the last card is deleted', async () => {
      const [first, middle, last] = await createColumn(owner, 3);

      await remove(owner, last);

      expect(await storedColumn(owner.userId)).toEqual([
        { id: first, position: 0 },
        { id: middle, position: 1 },
      ]);
    });

    it('moves every other card up when the first card is deleted', async () => {
      const [first, middle, last] = await createColumn(owner, 3);

      await remove(owner, first);

      expect(await storedColumn(owner.userId)).toEqual([
        { id: middle, position: 0 },
        { id: last, position: 1 },
      ]);
    });

    it('leaves other columns and other users untouched', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const [first] = await createColumn(owner, 2);
      const appliedColumn = await createColumn(
        owner,
        2,
        ApplicationStatus.APPLIED,
      );
      const othersColumn = await createColumn(other, 2);

      const response = await remove(owner, first);

      // Renumbering another user's cards would collide with their own positions and
      // fail the whole delete, so the status is part of this check.
      expect(response.status).toBe(204);
      expect(
        await storedColumn(owner.userId, ApplicationStatus.APPLIED),
      ).toEqual([
        { id: appliedColumn[0], position: 0 },
        { id: appliedColumn[1], position: 1 },
      ]);
      expect(await storedColumn(other.userId)).toEqual([
        { id: othersColumn[0], position: 0 },
        { id: othersColumn[1], position: 1 },
      ]);
    });

    it('does not count moving up as an edit of the moved card', async () => {
      const [first, second] = await createColumn(owner, 2);
      await app
        .get(DataSource)
        .query('UPDATE "applications" SET "updated_at" = $1 WHERE "id" = $2', [
          LONG_AGO,
          second,
        ]);

      await remove(owner, first);

      const moved = await get(owner, second);
      expect(moved.body).toMatchObject({
        position: 0,
        updatedAt: LONG_AGO.toISOString(),
      });
    });

    it('deletes the status history of the application', async () => {
      const id = await createdId(owner);

      await remove(owner, id);

      const history = await app
        .get(DataSource)
        .getRepository(StatusHistoryEntry)
        .countBy({ applicationId: id });
      expect(history).toBe(0);
    });

    it('returns 404 for an application of another user and keeps it', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignId = await createdId(other);

      const response = await remove(owner, foreignId);

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(await storedColumn(other.userId)).toEqual([
        { id: foreignId, position: 0 },
      ]);
    });

    it('returns 404 when the application was already deleted', async () => {
      const id = await createdId(owner);
      await remove(owner, id);

      const response = await remove(owner, id);

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
    });

    it('rejects a malformed id with 400', async () => {
      const response = await remove(owner, MALFORMED_ID);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('rejects a request without an access token with 401', async () => {
      const id = await createdId(owner);

      const response = await request(app.getHttpServer()).delete(
        `${APPLICATIONS_PATH}/${id}`,
      );

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('keeps positions dense when a create and a delete in one column run concurrently', async () => {
      const [first] = await createColumn(owner, 3);
      holdBoardLocksUntilAllArrive(CONCURRENT_CREATE_AND_DELETE);

      const [created, deleted] = await Promise.all([
        create(owner, MINIMAL_BODY),
        remove(owner, first),
      ]);

      expect([created.status, deleted.status]).toEqual([201, 204]);
      expect(
        (await storedColumn(owner.userId)).map((card) => card.position),
      ).toEqual([0, 1, 2]);
    });
  });
});
