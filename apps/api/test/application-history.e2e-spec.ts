import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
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

/** The smallest valid create body. */
const MINIMAL_BODY = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/** One history entry as the tests compare it, without the generated id and time. */
interface Transition {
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

describe('GET /applications/:id/history (e2e)', () => {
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

  /** Sends `GET /applications/:id/history` as the given user. */
  function getHistory(user: RegisteredUser, id: string): request.Test {
    return request(app.getHttpServer())
      .get(`${APPLICATIONS_PATH}/${id}/history`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Creates an application of the user in a column and returns its id. */
  async function createApplication(
    user: RegisteredUser,
    status = ApplicationStatus.WISHLIST,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ ...MINIMAL_BODY, status });
    return String(response.body.id);
  }

  /** Moves an application of the user to the top of a column. */
  async function moveTo(
    user: RegisteredUser,
    id: string,
    status: ApplicationStatus,
  ): Promise<void> {
    await request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}/move`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ status, position: 0 });
  }

  /** The history of an application as the API returns it, reduced to the transitions. */
  async function transitionsOf(
    user: RegisteredUser,
    id: string,
  ): Promise<Transition[]> {
    const response = await getHistory(user, id);
    const items: Transition[] = response.body.items;
    return items.map(({ fromStatus, toStatus }) => ({ fromStatus, toStatus }));
  }

  describe('response', () => {
    it('returns exactly one entry with a null fromStatus for a new application', async () => {
      const id = await createApplication(owner, ApplicationStatus.APPLIED);

      const response = await getHistory(owner, id);

      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({
        items: [
          {
            id: expect.stringMatching(UUID_PATTERN),
            fromStatus: null,
            toStatus: ApplicationStatus.APPLIED,
            changedAt: expect.stringMatching(ISO_DATE_PATTERN),
          },
        ],
      });
    });

    it('lists the changes oldest first with the right from and to statuses', async () => {
      const id = await createApplication(owner);
      await moveTo(owner, id, ApplicationStatus.APPLIED);
      await moveTo(owner, id, ApplicationStatus.INTERVIEW);
      await moveTo(owner, id, ApplicationStatus.WISHLIST);

      const transitions = await transitionsOf(owner, id);

      expect(transitions).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
        {
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.APPLIED,
        },
        {
          fromStatus: ApplicationStatus.APPLIED,
          toStatus: ApplicationStatus.INTERVIEW,
        },
        {
          fromStatus: ApplicationStatus.INTERVIEW,
          toStatus: ApplicationStatus.WISHLIST,
        },
      ]);
    });

    it('adds no entry for a move inside the same column', async () => {
      const id = await createApplication(owner);
      await createApplication(owner);

      await moveTo(owner, id, ApplicationStatus.WISHLIST);

      expect(await transitionsOf(owner, id)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
      ]);
    });

    it('never contains the entries of another application of the same user', async () => {
      const id = await createApplication(owner);
      const sibling = await createApplication(owner);
      await moveTo(owner, sibling, ApplicationStatus.OFFER);

      expect(await transitionsOf(owner, id)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
      ]);
    });

    it('never contains the entries of another user', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const id = await createApplication(owner);
      const othersId = await createApplication(other);
      await moveTo(other, othersId, ApplicationStatus.REJECTED);
      await moveTo(owner, id, ApplicationStatus.APPLIED);

      expect(await transitionsOf(owner, id)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
        {
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.APPLIED,
        },
      ]);
      expect(await transitionsOf(other, othersId)).toEqual([
        { fromStatus: null, toStatus: ApplicationStatus.WISHLIST },
        {
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.REJECTED,
        },
      ]);
    });
  });

  describe('ownership', () => {
    it('returns 404 for an application of another user, the same as for a missing one', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignId = await createApplication(other);

      const foreign = await getHistory(owner, foreignId);

      const missing = await getHistory(owner, MISSING_APPLICATION_ID);
      expect(foreign.status).toBe(404);
      expect(foreign.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(withoutOccurrence(foreign.body)).toStrictEqual(
        withoutOccurrence(missing.body),
      );
    });
  });

  describe('errors', () => {
    it('rejects a request without an access token with 401', async () => {
      const id = await createApplication(owner);

      const response = await request(app.getHttpServer()).get(
        `${APPLICATIONS_PATH}/${id}/history`,
      );

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('rejects a malformed id with 400', async () => {
      const response = await getHistory(owner, MALFORMED_ID);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });
  });
});
