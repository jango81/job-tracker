import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource, type Repository } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
} from './builders/application.builder.js';
import {
  buildRecruiterContact,
  RECRUITER_CONTACT_EMAIL,
  RECRUITER_CONTACT_NAME,
  RECRUITER_CONTACT_NOTE,
  RECRUITER_CONTACT_PHONE,
  RECRUITER_CONTACT_PROFILE_URL,
} from './builders/recruiter-contact.builder.js';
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
const RESOURCE_NOT_FOUND_TYPE =
  'https://job-tracker.example/errors/resource-not-found';
const CONFLICT_TYPE = 'https://job-tracker.example/errors/conflict';
/** A path segment that is not a UUID. */
const MALFORMED_ID = 'not-a-uuid';
/** A well-formed id that no contact has. */
const MISSING_CONTACT_ID = '00000000-0000-4000-8000-000000000002';
/** A script link smuggled into the body; it must neither be accepted nor echoed. */
const SCRIPT_URL = 'javascript:alert(document.cookie)';
/** Most contacts one application may have (`RECRUITER_CONTACT_LIMITS.maxPerApplication`). */
const CONTACT_LIMIT = 20;
/** Every key of a contact in a response, sorted. */
const CONTACT_KEYS = [
  'createdAt',
  'email',
  'id',
  'name',
  'note',
  'phone',
  'profileUrl',
  'updatedAt',
];

/** A create body with every field set. */
const FULL_BODY = {
  name: RECRUITER_CONTACT_NAME,
  email: RECRUITER_CONTACT_EMAIL,
  phone: RECRUITER_CONTACT_PHONE,
  profileUrl: RECRUITER_CONTACT_PROFILE_URL,
  note: RECRUITER_CONTACT_NOTE,
};

/** Path of the contacts of one application. */
const contactsPath = (id: string) => `${APPLICATIONS_PATH}/${id}/contacts`;

describe('recruiter contacts endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let contacts: Repository<RecruiterContact>;
  let owner: RegisteredUser;
  let applicationId: string;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    contacts = app.get(DataSource).getRepository(RecruiterContact);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    owner = await registerUser(app, OWNER_EMAIL);
    applicationId = await createApplication(owner);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Creates an application through the API and returns its id. */
  async function createApplication(user: RegisteredUser): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ company: APPLICATION_COMPANY, role: APPLICATION_ROLE });
    return String(response.body.id);
  }

  /** Sends `POST /applications/:id/contacts` as the given user. */
  function create(
    user: RegisteredUser,
    id: string,
    body: object = FULL_BODY,
  ): request.Test {
    return request(app.getHttpServer())
      .post(contactsPath(id))
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Sends `PATCH /applications/:id/contacts/:contactId` as the given user. */
  function patch(
    user: RegisteredUser,
    id: string,
    contactId: string,
    body: object,
  ): request.Test {
    return request(app.getHttpServer())
      .patch(`${contactsPath(id)}/${contactId}`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send(body);
  }

  /** Sends `DELETE /applications/:id/contacts/:contactId` as the given user. */
  function remove(
    user: RegisteredUser,
    id: string,
    contactId: string,
  ): request.Test {
    return request(app.getHttpServer())
      .delete(`${contactsPath(id)}/${contactId}`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Creates a contact through the API and returns its id. */
  async function createdContactId(
    user: RegisteredUser,
    id: string,
  ): Promise<string> {
    const response = await create(user, id);
    return String(response.body.id);
  }

  /** The stored contact, or `null` when it does not exist. */
  const storedContact = (id: string) => contacts.findOneBy({ id });

  describe('POST /applications/:id/contacts', () => {
    it('creates a contact and returns exactly the public fields', async () => {
      const response = await create(owner, applicationId);

      expect(response.status).toBe(201);
      expect(Object.keys(response.body).toSorted()).toEqual(CONTACT_KEYS);
      expect(response.body).toEqual({
        ...FULL_BODY,
        id: expect.stringMatching(UUID_PATTERN),
        createdAt: expect.stringMatching(ISO_DATE_PATTERN),
        updatedAt: expect.stringMatching(ISO_DATE_PATTERN),
      });
    });

    it('stores the contact under the application', async () => {
      const response = await create(owner, applicationId);

      const stored = await storedContact(String(response.body.id));
      expect(stored).toMatchObject({ applicationId, ...FULL_BODY });
    });

    it('stores omitted optional fields as null', async () => {
      const response = await create(owner, applicationId, {
        name: RECRUITER_CONTACT_NAME,
      });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      });
    });

    it('does not change the updated_at of the application', async () => {
      const applications = app.get(DataSource).getRepository(Application);
      const before = await applications.findOneByOrFail({ id: applicationId });

      await create(owner, applicationId);

      const after = await applications.findOneByOrFail({ id: applicationId });
      expect(after.updatedAt).toEqual(before.updatedAt);
    });

    it('rejects a request without an access token with 401', async () => {
      const response = await request(app.getHttpServer())
        .post(contactsPath(applicationId))
        .send(FULL_BODY);

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it.each(['applicationId', 'id'])(
      'rejects %s in the body with 400',
      async (field) => {
        const response = await create(owner, applicationId, {
          ...FULL_BODY,
          [field]: randomUUID(),
        });

        expect(response.status).toBe(400);
        expect(response.body.errors).toEqual([
          expect.objectContaining({ pointer: `#/${field}` }),
        ]);
      },
    );

    it('rejects a javascript: profile link with 400 and does not echo it', async () => {
      const response = await create(owner, applicationId, {
        ...FULL_BODY,
        profileUrl: SCRIPT_URL,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toEqual([
        expect.objectContaining({ pointer: '#/profileUrl' }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain(SCRIPT_URL);
    });

    it('rejects a malformed application id with 400', async () => {
      const response = await create(owner, MALFORMED_ID);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('returns 404 for an application of another user and adds no contact', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createApplication(other);

      const response = await create(owner, foreignApplicationId);

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(
        await contacts.countBy({ applicationId: foreignApplicationId }),
      ).toBe(0);
    });

    it('rejects the 21st contact of an application with 409', async () => {
      await contacts.insert(
        Array.from({ length: CONTACT_LIMIT }, () =>
          buildRecruiterContact({ id: randomUUID(), applicationId }),
        ),
      );

      const response = await create(owner, applicationId);

      expect(response.status).toBe(409);
      expect(response.body.type).toBe(CONFLICT_TYPE);
      expect(response.body.detail).toBe(
        'An application can have at most 20 contacts.',
      );
      expect(await contacts.countBy({ applicationId })).toBe(CONTACT_LIMIT);
    });
  });

  describe('PATCH /applications/:id/contacts/:contactId', () => {
    let contactId: string;

    beforeEach(async () => {
      contactId = await createdContactId(owner, applicationId);
    });

    it('changes only the fields in the body', async () => {
      const response = await patch(owner, applicationId, contactId, {
        phone: '+380 67 765 43 21',
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        ...FULL_BODY,
        id: contactId,
        phone: '+380 67 765 43 21',
      });
    });

    it('clears the email when it is sent as null', async () => {
      const response = await patch(owner, applicationId, contactId, {
        email: null,
      });

      expect(response.status).toBe(200);
      expect(response.body.email).toBeNull();
      expect(await storedContact(contactId)).toMatchObject({ email: null });
    });

    it('returns the contact unchanged for an empty body', async () => {
      const response = await patch(owner, applicationId, contactId, {});

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ ...FULL_BODY, id: contactId });
    });

    it('rejects a null name with 400', async () => {
      const response = await patch(owner, applicationId, contactId, {
        name: null,
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
      expect(response.body.errors).toContainEqual(
        expect.objectContaining({ pointer: '#/name' }),
      );
    });

    it.each(['applicationId', 'id'])(
      'rejects %s in the body with 400 and keeps the contact',
      async (field) => {
        const response = await patch(owner, applicationId, contactId, {
          [field]: randomUUID(),
        });

        expect(response.status).toBe(400);
        expect(await storedContact(contactId)).toMatchObject({
          applicationId,
        });
      },
    );

    it('rejects a request without an access token with 401 and keeps the contact', async () => {
      const response = await request(app.getHttpServer())
        .patch(`${contactsPath(applicationId)}/${contactId}`)
        .send({ name: 'Hijacked' });

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
      expect(await storedContact(contactId)).toMatchObject({
        name: RECRUITER_CONTACT_NAME,
      });
    });

    it('rejects a malformed contact id with 400', async () => {
      const response = await patch(owner, applicationId, MALFORMED_ID, {
        phone: '+380 67 765 43 21',
      });

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('returns 404 application-not-found for an application of another user and keeps its contact', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createApplication(other);
      const foreignContactId = await createdContactId(
        other,
        foreignApplicationId,
      );

      const response = await patch(
        owner,
        foreignApplicationId,
        foreignContactId,
        { name: 'Hijacked' },
      );

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(await storedContact(foreignContactId)).toMatchObject({
        applicationId: foreignApplicationId,
        name: RECRUITER_CONTACT_NAME,
      });
    });

    it('returns 404 resource-not-found for a contact of another application and keeps it', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createApplication(other);
      const foreignContactId = await createdContactId(
        other,
        foreignApplicationId,
      );

      const response = await patch(owner, applicationId, foreignContactId, {
        name: 'Hijacked',
      });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(RESOURCE_NOT_FOUND_TYPE);
      expect(response.body.detail).toBe('No contact with the given id exists.');
      expect(await storedContact(foreignContactId)).toMatchObject({
        applicationId: foreignApplicationId,
        name: RECRUITER_CONTACT_NAME,
      });
    });

    it('returns 404 resource-not-found for a missing contact', async () => {
      const response = await patch(owner, applicationId, MISSING_CONTACT_ID, {
        name: 'John Hiring',
      });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(RESOURCE_NOT_FOUND_TYPE);
    });
  });

  describe('DELETE /applications/:id/contacts/:contactId', () => {
    let contactId: string;

    beforeEach(async () => {
      contactId = await createdContactId(owner, applicationId);
    });

    it('deletes the contact with 204', async () => {
      const response = await remove(owner, applicationId, contactId);

      expect(response.status).toBe(204);
      expect(await storedContact(contactId)).toBeNull();
    });

    it('returns 404 for a PATCH of the deleted contact', async () => {
      await remove(owner, applicationId, contactId);

      const response = await patch(owner, applicationId, contactId, {
        name: 'John Hiring',
      });

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(RESOURCE_NOT_FOUND_TYPE);
    });

    it('rejects a request without an access token with 401', async () => {
      const response = await request(app.getHttpServer()).delete(
        `${contactsPath(applicationId)}/${contactId}`,
      );

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('rejects a malformed contact id with 400', async () => {
      const response = await remove(owner, applicationId, MALFORMED_ID);

      expect(response.status).toBe(400);
      expect(response.body.type).toBe(VALIDATION_ERROR_TYPE);
    });

    it('returns 404 application-not-found for an application of another user and keeps its contact', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createApplication(other);
      const foreignContactId = await createdContactId(
        other,
        foreignApplicationId,
      );

      const response = await remove(
        owner,
        foreignApplicationId,
        foreignContactId,
      );

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(APPLICATION_NOT_FOUND_TYPE);
      expect(await storedContact(foreignContactId)).not.toBeNull();
    });

    it('returns 404 resource-not-found for a contact of another application and keeps it', async () => {
      const other = await registerUser(app, OTHER_EMAIL);
      const foreignApplicationId = await createApplication(other);
      const foreignContactId = await createdContactId(
        other,
        foreignApplicationId,
      );

      const response = await remove(owner, applicationId, foreignContactId);

      expect(response.status).toBe(404);
      expect(response.body.type).toBe(RESOURCE_NOT_FOUND_TYPE);
      expect(await storedContact(foreignContactId)).not.toBeNull();
    });
  });
});
