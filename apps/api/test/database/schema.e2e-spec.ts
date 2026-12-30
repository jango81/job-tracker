import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type Repository } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { Session } from '@/auth/entities/session.entity.js';
import { User } from '@/users/entities/user.entity.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
} from '../builders/application.builder.js';
import { LOGO_KEY } from '../builders/logo.builder.js';
import {
  RECRUITER_CONTACT_EMAIL,
  RECRUITER_CONTACT_NAME,
  RECRUITER_CONTACT_NOTE,
  RECRUITER_CONTACT_PHONE,
  RECRUITER_CONTACT_PROFILE_URL,
} from '../builders/recruiter-contact.builder.js';
import { USER_EMAIL, USER_PASSWORD_HASH } from '../builders/user.builder.js';
import { createTestApp } from '../utils/create-test-app.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';

/** SQLSTATE of a unique violation. */
const UNIQUE_VIOLATION = '23505';

/** SQLSTATE of a check constraint violation. */
const CHECK_VIOLATION = '23514';

/** SQLSTATE of a foreign key violation. */
const FOREIGN_KEY_VIOLATION = '23503';

/** SQLSTATE of a NOT NULL violation. */
const NOT_NULL_VIOLATION = '23502';

/** SQLSTATE of a value that is not valid for its type (here: an unknown enum label). */
const INVALID_TEXT_REPRESENTATION = '22P02';

/** A SHA-256 hex digest, the stored form of a refresh token. */
const REFRESH_TOKEN_HASH =
  '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

/** Session end, far enough in the future to never matter for the schema tests. */
const SESSION_EXPIRES_AT = new Date('2030-01-01T00:00:00.000Z');

/** Id of a user that does not exist. */
const MISSING_USER_ID = '00000000-0000-4000-8000-000000000000';

/** Id of an application that does not exist. */
const MISSING_APPLICATION_ID = '00000000-0000-4000-8000-000000000001';

/** A status that is not a label of the `application_status` enum. */
const UNKNOWN_STATUS = 'archived';

/** First position in a board column. */
const FIRST_POSITION = 0;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('database schema (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('users', () => {
    let users: Repository<User>;

    beforeEach(() => {
      users = app.get(DataSource).getRepository(User);
    });

    it('generates the id and the timestamps on insert', async () => {
      const saved = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );

      expect(saved.id).toMatch(UUID_PATTERN);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved.updatedAt).toBeInstanceOf(Date);
    });

    it('rejects a second user with the same email', async () => {
      await users.insert({
        email: USER_EMAIL,
        passwordHash: USER_PASSWORD_HASH,
      });

      const duplicate = users.insert({
        email: USER_EMAIL,
        passwordHash: USER_PASSWORD_HASH,
      });

      await expect(duplicate).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'UQ_users_email',
      });
    });

    it('rejects an email that is not lowercase', async () => {
      const insert = users.insert({
        email: 'Jane.Doe@Example.com',
        passwordHash: USER_PASSWORD_HASH,
      });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_users_email_lowercase',
      });
    });
  });

  describe('sessions', () => {
    let users: Repository<User>;
    let sessions: Repository<Session>;
    let userId: string;

    beforeEach(async () => {
      const dataSource = app.get(DataSource);
      users = dataSource.getRepository(User);
      sessions = dataSource.getRepository(Session);
      const user = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );
      userId = user.id;
    });

    it('deletes the sessions of a user when the user is deleted', async () => {
      await sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await users.delete({ id: userId });

      expect(await sessions.countBy({ userId })).toBe(0);
    });

    it('rejects a second session with the same refresh token hash', async () => {
      await sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      const duplicate = sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await expect(duplicate).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'UQ_sessions_refresh_token_hash',
      });
    });

    it('rejects a session of a user that does not exist', async () => {
      const insert = sessions.insert({
        userId: MISSING_USER_ID,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await expect(insert).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'FK_sessions_user_id',
      });
    });
  });

  describe('applications', () => {
    let users: Repository<User>;
    let applications: Repository<Application>;
    let userId: string;

    /** Inserts an application of the test user; `overrides` hold what the test is about. */
    const insertApplication = (overrides: Partial<Application> = {}) =>
      applications.insert({
        userId,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        vacancyUrl: APPLICATION_VACANCY_URL,
        status: ApplicationStatus.APPLIED,
        position: FIRST_POSITION,
        ...overrides,
      });

    beforeEach(async () => {
      const dataSource = app.get(DataSource);
      users = dataSource.getRepository(User);
      applications = dataSource.getRepository(Application);
      const user = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );
      userId = user.id;
    });

    it('generates the id and the timestamps on insert', async () => {
      const saved = await applications.save(
        applications.create({
          userId,
          company: APPLICATION_COMPANY,
          role: APPLICATION_ROLE,
          position: FIRST_POSITION,
        }),
      );

      expect(saved.id).toMatch(UUID_PATTERN);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved.updatedAt).toBeInstanceOf(Date);
    });

    it('defaults the status to wishlist when none is given', async () => {
      await insertApplication({ id: APPLICATION_ID, status: undefined });

      const stored = await applications.findOneByOrFail({ id: APPLICATION_ID });

      expect(stored.status).toBe(ApplicationStatus.WISHLIST);
    });

    it('rejects a status that is not an application_status label', async () => {
      // Raw SQL: the entity type does not allow a status outside the enum.
      const insert = app.get(DataSource).query(
        `INSERT INTO "applications" ("user_id", "company", "role", "status", "position")
         VALUES ($1, $2, $3, $4, $5)`,
        [
          userId,
          APPLICATION_COMPANY,
          APPLICATION_ROLE,
          UNKNOWN_STATUS,
          FIRST_POSITION,
        ],
      );

      await expect(insert).rejects.toMatchObject({
        code: INVALID_TEXT_REPRESENTATION,
      });
    });

    it('rejects a blank company', async () => {
      const insert = insertApplication({ company: '   ' });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_applications_company_not_blank',
      });
    });

    it('rejects a blank role', async () => {
      const insert = insertApplication({ role: '   ' });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_applications_role_not_blank',
      });
    });

    it('rejects a vacancy link that is not http or https', async () => {
      const insert = insertApplication({ vacancyUrl: 'javascript:alert(1)' });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_applications_vacancy_url_http',
      });
    });

    it('accepts a lowercase SHA-256 hex logo key', async () => {
      await insertApplication({ logoKey: LOGO_KEY });

      expect(await applications.countBy({ userId, logoKey: LOGO_KEY })).toBe(1);
    });

    it.each([
      ['upper case', LOGO_KEY.toUpperCase()],
      ['63 characters', LOGO_KEY.slice(0, 63)],
    ])('rejects a logo key of %s', async (_name, logoKey) => {
      const insert = insertApplication({ logoKey });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_applications_logo_key_sha256',
      });
    });

    it('accepts an application without a vacancy link', async () => {
      await insertApplication({ vacancyUrl: null });

      expect(await applications.countBy({ userId })).toBe(1);
    });

    it('rejects a negative position', async () => {
      const insert = insertApplication({ position: -1 });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_applications_position_non_negative',
      });
    });

    it('rejects a second card at the same position of the same column', async () => {
      await insertApplication();

      const duplicate = insertApplication();

      await expect(duplicate).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'UQ_applications_user_status_position',
      });
    });

    it('keeps the position constraint deferrable but not deferred by default', async () => {
      const rows: { condeferrable: boolean; condeferred: boolean }[] = await app
        .get(DataSource)
        .query(
          `SELECT condeferrable, condeferred FROM pg_constraint
           WHERE conname = $1 AND conrelid = 'applications'::regclass`,
          ['UQ_applications_user_status_position'],
        );

      expect(rows).toEqual([{ condeferrable: true, condeferred: false }]);
    });

    it('rejects an application of a user that does not exist', async () => {
      const insert = insertApplication({ userId: MISSING_USER_ID });

      await expect(insert).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'FK_applications_user_id',
      });
    });

    it('deletes the applications of a user when the user is deleted', async () => {
      await insertApplication();

      await users.delete({ id: userId });

      expect(await applications.countBy({ userId })).toBe(0);
    });
  });

  describe('status_history', () => {
    let users: Repository<User>;
    let applications: Repository<Application>;
    let history: Repository<StatusHistoryEntry>;
    let userId: string;

    beforeEach(async () => {
      const dataSource = app.get(DataSource);
      users = dataSource.getRepository(User);
      applications = dataSource.getRepository(Application);
      history = dataSource.getRepository(StatusHistoryEntry);
      const user = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );
      userId = user.id;
      await applications.insert({
        id: APPLICATION_ID,
        userId,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        status: ApplicationStatus.APPLIED,
        position: FIRST_POSITION,
      });
    });

    it('generates the id and changed_at on insert', async () => {
      const saved = await history.save(
        history.create({
          applicationId: APPLICATION_ID,
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.APPLIED,
        }),
      );

      expect(saved.id).toMatch(UUID_PATTERN);
      expect(saved.changedAt).toBeInstanceOf(Date);
    });

    it('accepts an entry without from_status (the creation entry)', async () => {
      await history.insert({
        applicationId: APPLICATION_ID,
        fromStatus: null,
        toStatus: ApplicationStatus.WISHLIST,
      });

      expect(await history.countBy({ applicationId: APPLICATION_ID })).toBe(1);
    });

    it('rejects an entry without to_status', async () => {
      // Raw SQL: the entity type does not allow a missing `toStatus`.
      const insert = app
        .get(DataSource)
        .query(
          `INSERT INTO "status_history" ("application_id", "to_status") VALUES ($1, NULL)`,
          [APPLICATION_ID],
        );

      await expect(insert).rejects.toMatchObject({
        code: NOT_NULL_VIOLATION,
        column: 'to_status',
      });
    });

    it('rejects an entry of an application that does not exist', async () => {
      const insert = history.insert({
        applicationId: MISSING_APPLICATION_ID,
        toStatus: ApplicationStatus.WISHLIST,
      });

      await expect(insert).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'FK_status_history_application_id',
      });
    });

    it('deletes the history of an application when the application is deleted', async () => {
      await history.insert({
        applicationId: APPLICATION_ID,
        toStatus: ApplicationStatus.APPLIED,
      });

      await applications.delete({ id: APPLICATION_ID });

      expect(await history.countBy({ applicationId: APPLICATION_ID })).toBe(0);
    });

    it('deletes the history through the applications when the user is deleted', async () => {
      await history.insert({
        applicationId: APPLICATION_ID,
        toStatus: ApplicationStatus.APPLIED,
      });

      await users.delete({ id: userId });

      expect(await history.countBy({ applicationId: APPLICATION_ID })).toBe(0);
    });
  });

  describe('recruiter_contacts', () => {
    let users: Repository<User>;
    let applications: Repository<Application>;
    let contacts: Repository<RecruiterContact>;
    let userId: string;

    /** Inserts a contact of the test application; `overrides` hold what the test is about. */
    const insertContact = (overrides: Partial<RecruiterContact> = {}) =>
      contacts.insert({
        applicationId: APPLICATION_ID,
        name: RECRUITER_CONTACT_NAME,
        ...overrides,
      });

    beforeEach(async () => {
      const dataSource = app.get(DataSource);
      users = dataSource.getRepository(User);
      applications = dataSource.getRepository(Application);
      contacts = dataSource.getRepository(RecruiterContact);
      const user = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );
      userId = user.id;
      await applications.insert({
        id: APPLICATION_ID,
        userId,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        status: ApplicationStatus.APPLIED,
        position: FIRST_POSITION,
      });
    });

    it('generates the id and the timestamps on insert', async () => {
      const saved = await contacts.save(
        contacts.create({
          applicationId: APPLICATION_ID,
          name: RECRUITER_CONTACT_NAME,
          email: RECRUITER_CONTACT_EMAIL,
          phone: RECRUITER_CONTACT_PHONE,
          profileUrl: RECRUITER_CONTACT_PROFILE_URL,
          note: RECRUITER_CONTACT_NOTE,
        }),
      );

      expect(saved.id).toMatch(UUID_PATTERN);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved.updatedAt).toBeInstanceOf(Date);
    });

    it('accepts a contact with only a name', async () => {
      await insertContact({
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      });

      expect(await contacts.countBy({ applicationId: APPLICATION_ID })).toBe(1);
    });

    it('rejects a blank name', async () => {
      const insert = insertContact({ name: '   ' });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_recruiter_contacts_name_not_blank',
      });
    });

    it('rejects a profile link that is not http or https', async () => {
      const insert = insertContact({ profileUrl: 'javascript:alert(1)' });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_recruiter_contacts_profile_url_http',
      });
    });

    it('rejects a contact of an application that does not exist', async () => {
      const insert = insertContact({ applicationId: MISSING_APPLICATION_ID });

      await expect(insert).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'FK_recruiter_contacts_application_id',
      });
    });

    it('deletes the contacts of an application when the application is deleted', async () => {
      await insertContact();

      await applications.delete({ id: APPLICATION_ID });

      expect(await contacts.countBy({ applicationId: APPLICATION_ID })).toBe(0);
    });

    it('deletes the contacts through the applications when the user is deleted', async () => {
      await insertContact();

      await users.delete({ id: userId });

      expect(await contacts.countBy({ applicationId: APPLICATION_ID })).toBe(0);
    });
  });
});
