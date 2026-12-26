import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource, type Repository } from 'typeorm';
import {
  APPLICATIONS_ROUTE,
  CONTACTS_ROUTE,
} from '@/applications/applications.constants.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { APPLICATION_ROLE } from './builders/application.builder.js';
import {
  buildRecruiterContact,
  RECRUITER_CONTACT_EMAIL,
  RECRUITER_CONTACT_NAME,
  RECRUITER_CONTACT_NOTE,
  RECRUITER_CONTACT_PHONE,
} from './builders/recruiter-contact.builder.js';
import { createTestApp } from './utils/create-test-app.js';
import { ApplicationSeeder } from './utils/seed-applications.js';
import { SqlQueryCounter } from './utils/sql-query-counter.js';
import { type RegisteredUser, registerUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const BASE_PATH = `/${API_PREFIX}/v${API_VERSION}`;
const APPLICATIONS_PATH = `${BASE_PATH}/${APPLICATIONS_ROUTE}`;
const CONTACTS_PATH = `${BASE_PATH}/${CONTACTS_ROUTE}`;
const OWNER_EMAIL = 'jane.doe@example.com';
const OTHER_EMAIL = 'john.roe@example.com';
const UNAUTHENTICATED_TYPE =
  'https://job-tracker.example/errors/unauthenticated';
const PRIVATE_NOTES = 'Private notes of the owner';
/** Keys of an item, sorted: the contact fields plus `application`. */
const ITEM_KEYS = [
  'application',
  'createdAt',
  'email',
  'id',
  'name',
  'note',
  'phone',
  'profileUrl',
  'updatedAt',
];
/** Keys of an item's application, sorted. */
const APPLICATION_KEYS = ['company', 'id', 'role', 'status'];
/** Two creation times; the list is ordered by them. */
const EARLIER = new Date('2026-03-01T10:00:00.000Z');
const LATER = new Date('2026-03-02T10:00:00.000Z');
/** Two ids that sort the same way as their names, for the id tiebreaker test. */
const LOWER_ID = '00000000-0000-4000-8000-0000000000a1';
const HIGHER_ID = '00000000-0000-4000-8000-0000000000b2';

/** One item of the list response, reduced to the parts the tests compare. */
interface ItemView {
  id: string;
  name: string;
  email: string | null;
  application: { id: string; company: string; role: string; status: string };
}

describe('GET /contacts (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let contacts: Repository<RecruiterContact>;
  let seeder: ApplicationSeeder;
  let queryCounter: SqlQueryCounter;
  let owner: RegisteredUser;
  let other: RegisteredUser;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    const dataSource = app.get(DataSource);
    contacts = dataSource.getRepository(RecruiterContact);
    seeder = new ApplicationSeeder(dataSource);
    queryCounter = new SqlQueryCounter(dataSource);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    owner = await registerUser(app, OWNER_EMAIL);
    other = await registerUser(app, OTHER_EMAIL);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Sends `GET /contacts` as the given user. */
  function listContacts(user: RegisteredUser): request.Test {
    return request(app.getHttpServer())
      .get(CONTACTS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /**
   * Creates an application through the API and returns its id. Throws on any answer
   * other than `201`, so a failed setup cannot hide behind an "absent" assertion.
   */
  async function createApplication(
    user: RegisteredUser,
    company: string,
    status = ApplicationStatus.WISHLIST,
    extra: object = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ company, role: APPLICATION_ROLE, status, ...extra });
    if (response.status !== 201) {
      throw new Error(`creating an application failed with ${response.status}`);
    }
    return String(response.body.id);
  }

  /**
   * Adds a contact to an application through the API and returns its id. Throws on any
   * answer other than `201`.
   */
  async function createContact(
    user: RegisteredUser,
    applicationId: string,
    overrides: object = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`${APPLICATIONS_PATH}/${applicationId}/contacts`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ name: RECRUITER_CONTACT_NAME, ...overrides });
    if (response.status !== 201) {
      throw new Error(`creating a contact failed with ${response.status}`);
    }
    return String(response.body.id);
  }

  /**
   * Inserts a contact row directly, so a test controls `created_at` and the id. Every
   * contact gets a fresh id unless the overrides name one.
   */
  async function insertContact(
    applicationId: string,
    overrides: Partial<RecruiterContact> = {},
  ): Promise<void> {
    await contacts.insert(
      buildRecruiterContact({
        id: randomUUID(),
        applicationId,
        ...overrides,
      }),
    );
  }

  /** Inserts one contact for each application, in one statement. */
  async function insertOneContactEach(
    applicationIds: readonly string[],
  ): Promise<void> {
    await contacts.insert(
      applicationIds.map((applicationId) =>
        buildRecruiterContact({ id: randomUUID(), applicationId }),
      ),
    );
  }

  it('rejects a request without an access token with 401', async () => {
    const response = await request(app.getHttpServer()).get(CONTACTS_PATH);

    expect(response.status).toBe(401);
    expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
  });

  it('returns an empty items list for a user without contacts', async () => {
    const response = await listContacts(owner);

    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ items: [] });
  });

  it('returns only the item and application keys, with no extra fields', async () => {
    const applicationId = await createApplication(owner, 'Acme');
    await createContact(owner, applicationId, {
      email: RECRUITER_CONTACT_EMAIL,
      phone: RECRUITER_CONTACT_PHONE,
      note: RECRUITER_CONTACT_NOTE,
    });

    const response = await listContacts(owner);
    const [item] = response.body.items;

    expect(Object.keys(item).toSorted()).toStrictEqual(ITEM_KEYS);
    expect(Object.keys(item.application).toSorted()).toStrictEqual(
      APPLICATION_KEYS,
    );
  });

  it('never returns the application notes or the owner id', async () => {
    const applicationId = await createApplication(
      owner,
      'Acme',
      ApplicationStatus.WISHLIST,
      { notes: PRIVATE_NOTES },
    );
    await createContact(owner, applicationId);

    const response = await listContacts(owner);

    expect(response.text).not.toContain(PRIVATE_NOTES);
    expect(response.text).not.toContain(owner.userId);
  });

  it('lists the contacts of two applications oldest first', async () => {
    const first = await createApplication(owner, 'Acme');
    const second = await createApplication(owner, 'Globex');
    await insertContact(first, { name: 'Later', createdAt: LATER });
    await insertContact(second, { name: 'Earlier', createdAt: EARLIER });

    const response = await listContacts(owner);

    expect(
      response.body.items.map((item: ItemView) => item.name),
    ).toStrictEqual(['Earlier', 'Later']);
  });

  it('breaks equal creation times by contact id', async () => {
    const applicationId = await createApplication(owner, 'Acme');
    await insertContact(applicationId, {
      id: HIGHER_ID,
      name: 'Higher id',
      createdAt: EARLIER,
    });
    await insertContact(applicationId, {
      id: LOWER_ID,
      name: 'Lower id',
      createdAt: EARLIER,
    });

    const response = await listContacts(owner);

    expect(response.body.items.map((item: ItemView) => item.id)).toStrictEqual([
      LOWER_ID,
      HIGHER_ID,
    ]);
  });

  it('lists a person linked to two applications once per application', async () => {
    const first = await createApplication(owner, 'Acme');
    const second = await createApplication(owner, 'Globex');
    await insertContact(first, {
      name: RECRUITER_CONTACT_NAME,
      email: RECRUITER_CONTACT_EMAIL,
    });
    await insertContact(second, {
      name: RECRUITER_CONTACT_NAME,
      email: RECRUITER_CONTACT_EMAIL,
    });

    const response = await listContacts(owner);
    const items: ItemView[] = response.body.items;

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.name)).toStrictEqual([
      RECRUITER_CONTACT_NAME,
      RECRUITER_CONTACT_NAME,
    ]);
    expect(items.map((item) => item.application.id).toSorted()).toStrictEqual(
      [first, second].toSorted(),
    );
  });

  it('includes a contact of a rejected application', async () => {
    const applicationId = await createApplication(
      owner,
      'Initech',
      ApplicationStatus.REJECTED,
    );
    await createContact(owner, applicationId, { name: 'Rejected contact' });

    const response = await listContacts(owner);

    expect(response.body.items).toStrictEqual([
      expect.objectContaining({
        name: 'Rejected contact',
        application: expect.objectContaining({
          id: applicationId,
          status: 'rejected',
        }),
      }),
    ]);
  });

  it('shows each user only its own contacts', async () => {
    const ownApplication = await createApplication(owner, 'Acme');
    await createContact(owner, ownApplication, { name: 'Owner contact' });
    const otherApplication = await createApplication(other, 'Globex');
    await createContact(other, otherApplication, { name: 'Other contact' });

    const ownerResponse = await listContacts(owner);
    const otherResponse = await listContacts(other);

    expect(
      ownerResponse.body.items.map((item: ItemView) => item.name),
    ).toStrictEqual(['Owner contact']);
    expect(
      otherResponse.body.items.map((item: ItemView) => item.name),
    ).toStrictEqual(['Other contact']);
  });

  it('shows the new status of an application in the next read after a stage move', async () => {
    const applicationId = await createApplication(owner, 'Acme');
    await createContact(owner, applicationId);

    const move = await request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${applicationId}/move`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: ApplicationStatus.INTERVIEW, position: 0 });
    const response = await listContacts(owner);

    expect(move.status).toBe(200);
    expect(response.body.items[0].application).toStrictEqual({
      id: applicationId,
      company: 'Acme',
      role: APPLICATION_ROLE,
      status: 'interview',
    });
  });

  it('shows the new company of an application in the next read after an edit', async () => {
    const applicationId = await createApplication(owner, 'Acme');
    await createContact(owner, applicationId);

    const edit = await request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${applicationId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ company: 'Globex' });
    const response = await listContacts(owner);

    expect(edit.status).toBe(200);
    expect(response.body.items[0].application.company).toBe('Globex');
  });

  it('drops the contacts of an application that was deleted', async () => {
    const applicationId = await createApplication(owner, 'Acme');
    await createContact(owner, applicationId);
    const before = await listContacts(owner);

    const deletion = await request(app.getHttpServer())
      .delete(`${APPLICATIONS_PATH}/${applicationId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const response = await listContacts(owner);

    expect(before.body.items).toHaveLength(1);
    expect(deletion.status).toBe(204);
    expect(response.body).toStrictEqual({ items: [] });
  });

  it('sends the same number of SQL queries for 20 applications with contacts as for 2', async () => {
    const [first] = await seeder.seedColumn(
      owner.userId,
      ApplicationStatus.APPLIED,
      ['A'],
    );
    const [second] = await seeder.seedColumn(
      owner.userId,
      ApplicationStatus.WISHLIST,
      ['B'],
    );
    await insertOneContactEach([first.id, second.id]);
    const queriesForTwoApplications = await queryCounter.count(() =>
      listContacts(owner),
    );
    const more = await seeder.seedColumn(
      owner.userId,
      ApplicationStatus.INTERVIEW,
      Array.from({ length: 18 }, (_, index) => `Company ${index}`),
    );
    await insertOneContactEach(more.map(({ id }) => id));

    const queriesForTwentyApplications = await queryCounter.count(() =>
      listContacts(owner),
    );
    const response = await listContacts(owner);

    expect(queriesForTwoApplications).toBeGreaterThan(0);
    expect(response.body.items).toHaveLength(20);
    expect(queriesForTwentyApplications).toBe(queriesForTwoApplications);
  });
});
