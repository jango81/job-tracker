import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
} from './builders/application.builder.js';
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
/** A moment well before any test runs, written into `updated_at` before a move. */
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
/** A position far past the end of any column in these tests. */
const FAR_PAST_THE_END = 1000;
/** A user id smuggled into the body; it must neither be accepted nor echoed. */
const SMUGGLED_USER_ID = '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c';

/** The smallest valid create body. */
const MINIMAL_BODY = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/** One stored status history entry, reduced to what the tests compare. */
interface StoredHistoryEntry {
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
}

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

describe('PATCH /applications/:id/move (e2e)', () => {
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

  afterAll(async () => {
    await app.close();
  });

  /** Sends `PATCH /applications/:id/move` as the given user. */
  function move(user: RegisteredUser, id: string, body: object): request.Test {
    return request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}/move`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Creates `count` cards in one column of the user; ids come back in position order. */
  async function createColumn(
    user: RegisteredUser,
    count: number,
    status = ApplicationStatus.WISHLIST,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      // Sequential on purpose: each create must see the previous card.
      const response = await request(app.getHttpServer())
        .post(APPLICATIONS_PATH)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ ...MINIMAL_BODY, status });
      ids.push(String(response.body.id));
    }
    return ids;
  }

  /** The ids of one column of the user as stored, in position order. */
  async function storedColumn(
    userId: string,
    status = ApplicationStatus.WISHLIST,
  ): Promise<string[]> {
    const rows = await app
      .get(DataSource)
      .getRepository(Application)
      .find({ where: { userId, status }, order: { boardOrder: 'ASC' } });
    return rows.map(({ id }) => id);
  }

  /** The positions of one column of the user as stored, in position order. */
  async function storedPositions(
    userId: string,
    status = ApplicationStatus.WISHLIST,
  ): Promise<number[]> {
    const rows = await app
      .get(DataSource)
      .getRepository(Application)
      .find({ where: { userId, status }, order: { boardOrder: 'ASC' } });
    return rows.map(({ boardOrder }) => boardOrder);
  }

  /** The status history of one application, oldest first. */
  async function storedHistory(id: string): Promise<StoredHistoryEntry[]> {
    const rows = await app
      .get(DataSource)
      .getRepository(StatusHistoryEntry)
      .find({ where: { applicationId: id }, order: { changedAt: 'ASC' } });
    return rows.map(({ fromStatus, toStatus }) => ({ fromStatus, toStatus }));
  }

  /** Sets `updated_at` of a card to a long-ago moment. */
  async function ageCard(id: string): Promise<void> {
    await app
      .get(DataSource)
      .query('UPDATE "applications" SET "updated_at" = $1 WHERE "id" = $2', [
        LONG_AGO,
        id,
      ]);
  }

  describe('response', () => {
    it('returns the moved application with its new status and position', async () => {
      const [id] = await createColumn(owner, 1);
      await createColumn(owner, 2, ApplicationStatus.APPLIED);

      const response = await move(owner, id, {
        status: ApplicationStatus.APPLIED,
        position: 1,
      });

      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({
        id,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        vacancyUrl: null,
        status: ApplicationStatus.APPLIED,
        boardOrder: 1,
        nextStepAt: null,
        nextStepLabel: null,
        notes: null,
        createdAt: expect.stringMatching(ISO_DATE_PATTERN),
        updatedAt: expect.stringMatching(ISO_DATE_PATTERN),
      });
      expect(String(response.body.id)).toMatch(UUID_PATTERN);
    });
  });

  describe('moving inside a column', () => {
    it('reorders the column and writes no status history entry', async () => {
      const [first, second, third] = await createColumn(owner, 3);

      const response = await move(owner, third, {
        status: ApplicationStatus.WISHLIST,
        position: 0,
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        status: ApplicationStatus.WISHLIST,
        boardOrder: 0,
      });
      expect(await storedColumn(owner.userId)).toEqual([third, first, second]);
      expect(await storedHistory(third)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
      ]);
    });

    it('keeps the positions dense', async () => {
      const [first] = await createColumn(owner, 4);

      await move(owner, first, {
        status: ApplicationStatus.WISHLIST,
        position: 2,
      });

      expect(await storedPositions(owner.userId)).toEqual([0, 1, 2, 3]);
    });

    it('places the card last when the position is past the end of the column', async () => {
      const [first, second, third] = await createColumn(owner, 3);

      const response = await move(owner, first, {
        status: ApplicationStatus.WISHLIST,
        position: FAR_PAST_THE_END,
      });

      expect(response.body.boardOrder).toBe(2);
      expect(await storedColumn(owner.userId)).toEqual([second, third, first]);
    });

    it('leaves updatedAt and the history alone when the card is already at the position', async () => {
      const [, second] = await createColumn(owner, 3);
      await ageCard(second);

      const response = await move(owner, second, {
        status: ApplicationStatus.WISHLIST,
        position: 1,
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        boardOrder: 1,
        updatedAt: LONG_AGO.toISOString(),
      });
      expect(await storedHistory(second)).toHaveLength(1);
    });
  });

  describe('moving to another column', () => {
    it('writes one status history entry from the old to the new status', async () => {
      const [id] = await createColumn(owner, 1);

      await move(owner, id, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      expect(await storedHistory(id)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
        {
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.INTERVIEW,
        },
      ]);
    });

    it('inserts the card at the position and keeps both columns dense', async () => {
      const [first, middle, last] = await createColumn(owner, 3);
      const [appliedFirst, appliedSecond] = await createColumn(
        owner,
        2,
        ApplicationStatus.APPLIED,
      );

      const response = await move(owner, middle, {
        status: ApplicationStatus.APPLIED,
        position: 1,
      });

      expect(response.body).toMatchObject({
        status: ApplicationStatus.APPLIED,
        boardOrder: 1,
      });
      expect(await storedColumn(owner.userId)).toEqual([first, last]);
      expect(await storedPositions(owner.userId)).toEqual([0, 1]);
      expect(
        await storedColumn(owner.userId, ApplicationStatus.APPLIED),
      ).toEqual([appliedFirst, middle, appliedSecond]);
      expect(
        await storedPositions(owner.userId, ApplicationStatus.APPLIED),
      ).toEqual([0, 1, 2]);
    });

    it('places the card last in the target column when the position is past the end', async () => {
      const [id] = await createColumn(owner, 1);
      const applied = await createColumn(owner, 2, ApplicationStatus.APPLIED);

      const response = await move(owner, id, {
        status: ApplicationStatus.APPLIED,
        position: FAR_PAST_THE_END,
      });

      expect(response.body.boardOrder).toBe(2);
      expect(
        await storedColumn(owner.userId, ApplicationStatus.APPLIED),
      ).toEqual([...applied, id]);
    });

    it('moves into an empty column at position 0', async () => {
      const [id] = await createColumn(owner, 1);

      const response = await move(owner, id, {
        status: ApplicationStatus.OFFER,
        position: FAR_PAST_THE_END,
      });

      expect(response.body).toMatchObject({
        status: ApplicationStatus.OFFER,
        boardOrder: 0,
      });
    });

    it('does not touch the cards of other users', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const [id] = await createColumn(owner, 1);
      const othersApplied = await createColumn(
        other,
        2,
        ApplicationStatus.APPLIED,
      );

      const response = await move(owner, id, {
        status: ApplicationStatus.APPLIED,
        position: 0,
      });

      expect(response.body.boardOrder).toBe(0);
      expect(
        await storedColumn(other.userId, ApplicationStatus.APPLIED),
      ).toEqual(othersApplied);
      expect(
        await storedPositions(other.userId, ApplicationStatus.APPLIED),
      ).toEqual([0, 1]);
    });
  });

  describe('repeating a request', () => {
    it('gives the same response and writes nothing more the second time', async () => {
      const [id] = await createColumn(owner, 2);
      const body = { status: ApplicationStatus.APPLIED, position: 0 };
      const first = await move(owner, id, body);
      await ageCard(id);

      const second = await move(owner, id, body);

      expect(second.status).toBe(200);
      expect(second.body).toStrictEqual({
        ...first.body,
        updatedAt: LONG_AGO.toISOString(),
      });
      expect(await storedHistory(id)).toHaveLength(2);
    });
  });

  describe('ownership', () => {
    it('returns 404 for an application of another user, the same as for a missing one', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const [foreignId, foreignSecond] = await createColumn(other, 2);

      const foreign = await move(owner, foreignId, {
        status: ApplicationStatus.APPLIED,
        position: 0,
      });

      const missing = await move(owner, MISSING_APPLICATION_ID, {
        status: ApplicationStatus.APPLIED,
        position: 0,
      });
      expect(foreign.status).toBe(404);
      expect(foreign.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(withoutOccurrence(foreign.body)).toStrictEqual(
        withoutOccurrence(missing.body),
      );
      // The foreign card, its column and its history are unchanged.
      expect(await storedColumn(other.userId)).toEqual([
        foreignId,
        foreignSecond,
      ]);
      expect(await storedPositions(other.userId)).toEqual([0, 1]);
      expect(
        await storedColumn(other.userId, ApplicationStatus.APPLIED),
      ).toEqual([]);
      expect(await storedHistory(foreignId)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
      ]);
    });
  });

  describe('errors', () => {
    it('rejects a request without an access token with 401', async () => {
      const [id] = await createColumn(owner, 1);

      const response = await request(app.getHttpServer())
        .patch(`${APPLICATIONS_PATH}/${id}/move`)
        .send({ status: ApplicationStatus.APPLIED, position: 0 });

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('rejects a malformed id with 400', async () => {
      const response = await move(owner, MALFORMED_ID, {
        status: ApplicationStatus.APPLIED,
        position: 0,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it.each([
      ['a negative position', { status: 'applied', position: -1 }, 'position'],
      [
        'a fractional position',
        { status: 'applied', position: 1.5 },
        'position',
      ],
      ['a string position', { status: 'applied', position: '1' }, 'position'],
      ['a missing position', { status: 'applied' }, 'position'],
      ['a missing status', { position: 0 }, 'status'],
      ['an unknown status', { status: 'archived', position: 0 }, 'status'],
      [
        'a boardOrder',
        { status: 'applied', position: 0, boardOrder: 0 },
        'boardOrder',
      ],
    ])(
      'rejects %s with 400 and leaves the card where it was',
      async (_name, body, pointer) => {
        const [id] = await createColumn(owner, 1);

        const response = await move(owner, id, body);

        expect(response.status).toBe(400);
        expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
        expect(response.body.errors).toContainEqual(
          expect.objectContaining({ pointer: `#/${pointer}` }),
        );
        expect(await storedColumn(owner.userId)).toEqual([id]);
        expect(await storedHistory(id)).toHaveLength(1);
      },
    );

    it('rejects a userId in the body with 400 and does not echo it', async () => {
      const [id] = await createColumn(owner, 1);

      const response = await move(owner, id, {
        status: ApplicationStatus.APPLIED,
        position: 0,
        userId: SMUGGLED_USER_ID,
      });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/userId' }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain(SMUGGLED_USER_ID);
    });
  });
});
