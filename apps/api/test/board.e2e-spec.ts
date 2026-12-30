import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { BOARD_ROUTE } from '@/board/board.constants.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { APPLICATION_ROLE } from './builders/application.builder.js';
import { LOGO_KEY } from './builders/logo.builder.js';
import {
  buildRecruiterContact,
  RECRUITER_CONTACT_NAME,
} from './builders/recruiter-contact.builder.js';
import { createTestApp } from './utils/create-test-app.js';
import { ApplicationSeeder } from './utils/seed-applications.js';
import { SqlQueryCounter } from './utils/sql-query-counter.js';
import { type RegisteredUser, registerUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const BASE_PATH = `/${API_PREFIX}/v${API_VERSION}`;
const APPLICATIONS_PATH = `${BASE_PATH}/${APPLICATIONS_ROUTE}`;
const BOARD_PATH = `${BASE_PATH}/${BOARD_ROUTE}`;
const OWNER_EMAIL = 'jane.doe@example.com';
const OTHER_EMAIL = 'john.roe@example.com';
const UNAUTHENTICATED_TYPE =
  'https://job-tracker.example/errors/unauthenticated';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const NEXT_STEP_AT = '2026-12-01T09:30:00.000Z';
const NEXT_STEP_LABEL = 'Technical interview';
const PRIVATE_NOTES = 'Private notes of the owner';
const VACANCY_URL = 'https://jobs.example.com/backend-developer';
/** Public address of `LOGO_KEY` in this suite: storage is on and `S3_PUBLIC_URL` is set (vitest.config.e2e.ts). */
const LOGO_URL = `${String(process.env.S3_PUBLIC_URL)}/${LOGO_KEY}.webp`;

/** Statuses in column order, written out so the test does not reuse the code under test. */
const COLUMN_ORDER = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
];

/** The only keys of a card. */
const CARD_KEYS = [
  'company',
  'contactCount',
  'id',
  'logoUrl',
  'nextStepAt',
  'nextStepLabel',
  'role',
];

/** A column of the response, reduced to what the tests compare. */
interface ColumnView {
  status: ApplicationStatus;
  cards: { id: string; company: string }[];
}

describe('GET /board (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let owner: RegisteredUser;
  let dataSource: DataSource;
  let seeder: ApplicationSeeder;
  let queryCounter: SqlQueryCounter;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    dataSource = app.get(DataSource);
    seeder = new ApplicationSeeder(dataSource);
    queryCounter = new SqlQueryCounter(dataSource);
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

  /** Sends `GET /board` as the given user. */
  function getBoard(user: RegisteredUser): request.Test {
    return request(app.getHttpServer())
      .get(BOARD_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** Creates an application at the end of a column and returns its id. */
  async function createCard(
    user: RegisteredUser,
    company: string,
    status = ApplicationStatus.WISHLIST,
    extra: object = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ company, role: APPLICATION_ROLE, status, ...extra });
    return String(response.body.id);
  }

  /** Adds a contact to an application through the API and returns its id. */
  async function createContact(
    user: RegisteredUser,
    applicationId: string,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`${APPLICATIONS_PATH}/${applicationId}/contacts`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ name: RECRUITER_CONTACT_NAME });
    return String(response.body.id);
  }

  /** Deletes a contact of an application through the API. */
  async function deleteContact(
    user: RegisteredUser,
    applicationId: string,
    contactId: string,
  ): Promise<void> {
    await request(app.getHttpServer())
      .delete(`${APPLICATIONS_PATH}/${applicationId}/contacts/${contactId}`)
      .set('Authorization', `Bearer ${user.accessToken}`);
  }

  /** The contact count of every card of the user, keyed by application id. */
  async function contactCounts(
    user: RegisteredUser,
  ): Promise<Record<string, number>> {
    const response = await getBoard(user);
    const columns: { cards: { id: string; contactCount: number }[] }[] =
      response.body.columns;
    return Object.fromEntries(
      columns.flatMap(({ cards }) =>
        cards.map(({ id, contactCount }) => [id, contactCount]),
      ),
    );
  }

  /** Inserts `perApplication` contacts for each of the applications, in one statement. */
  async function seedContacts(
    applicationIds: readonly string[],
    perApplication: number,
  ): Promise<void> {
    await dataSource
      .getRepository(RecruiterContact)
      .insert(
        applicationIds.flatMap((applicationId) =>
          Array.from({ length: perApplication }, () =>
            buildRecruiterContact({ id: randomUUID(), applicationId }),
          ),
        ),
      );
  }

  /** Moves a card of the user to a column and a position. */
  async function moveCard(
    user: RegisteredUser,
    id: string,
    status: ApplicationStatus,
    position: number,
  ): Promise<void> {
    await request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}/move`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ status, position });
  }

  /** The companies of one column of the board, top to bottom. */
  async function companiesIn(
    user: RegisteredUser,
    status: ApplicationStatus,
  ): Promise<string[]> {
    const response = await getBoard(user);
    const columns: ColumnView[] = response.body.columns;
    const column = columns.find((candidate) => candidate.status === status);
    return (column?.cards ?? []).map(({ company }) => company);
  }

  /** Counts the SQL statements one `GET /board` sends (see `SqlQueryCounter`). */
  async function countQueriesOfGetBoard(user: RegisteredUser): Promise<number> {
    return queryCounter.count(() => getBoard(user));
  }

  it('rejects a request without an access token with 401', async () => {
    const response = await request(app.getHttpServer()).get(BOARD_PATH);

    expect(response.status).toBe(401);
    expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
  });

  it('returns six empty columns in column order for a user without applications', async () => {
    const response = await getBoard(owner);

    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({
      columns: COLUMN_ORDER.map((status) => ({ status, cards: [] })),
    });
  });

  it('returns a created card in the column of its status', async () => {
    const id = await createCard(owner, 'Acme', ApplicationStatus.SCREENING, {
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: NEXT_STEP_LABEL,
    });

    const response = await getBoard(owner);

    expect(response.status).toBe(200);
    expect(response.body.columns[2]).toStrictEqual({
      status: 'screening',
      cards: [
        {
          id,
          company: 'Acme',
          role: APPLICATION_ROLE,
          logoUrl: null,
          nextStepAt: NEXT_STEP_AT,
          nextStepLabel: NEXT_STEP_LABEL,
          contactCount: 0,
        },
      ],
    });
  });

  it('counts the contacts of every card', async () => {
    const withTwo = await createCard(owner, 'Two contacts');
    const withNone = await createCard(owner, 'No contacts');
    await createContact(owner, withTwo);
    await createContact(owner, withTwo);

    expect(await contactCounts(owner)).toEqual({
      [withTwo]: 2,
      [withNone]: 0,
    });
  });

  it('lowers the count when a contact is deleted', async () => {
    const id = await createCard(owner, 'Acme');
    const first = await createContact(owner, id);
    await createContact(owner, id);

    await deleteContact(owner, id, first);

    expect(await contactCounts(owner)).toEqual({ [id]: 1 });
  });

  it('never counts the contacts of another user', async () => {
    const other = await registerUser(app, OTHER_EMAIL);
    const ownCard = await createCard(owner, 'Owner card');
    const foreignCard = await createCard(other, 'Other card');
    await createContact(owner, ownCard);
    await createContact(other, foreignCard);
    await createContact(other, foreignCard);

    expect(await contactCounts(owner)).toEqual({ [ownCard]: 1 });
  });

  it('returns null next step fields for a card without a next step', async () => {
    await createCard(owner, 'Acme');

    const response = await getBoard(owner);

    expect(response.body.columns[0].cards[0]).toMatchObject({
      nextStepAt: null,
      nextStepLabel: null,
    });
  });

  it('serializes the id as a UUID and nextStepAt as an ISO 8601 string', async () => {
    await createCard(owner, 'Acme', ApplicationStatus.WISHLIST, {
      nextStepAt: NEXT_STEP_AT,
    });

    const response = await getBoard(owner);

    const [card] = response.body.columns[0].cards;
    expect(card.id).toMatch(UUID_PATTERN);
    expect(card.nextStepAt).toMatch(ISO_DATE_PATTERN);
  });

  it('gives a card exactly the public keys and never notes, vacancyUrl, position or userId', async () => {
    await createCard(owner, 'Acme', ApplicationStatus.WISHLIST, {
      notes: PRIVATE_NOTES,
      vacancyUrl: VACANCY_URL,
    });

    const response = await getBoard(owner);

    const [card] = response.body.columns[0].cards;
    expect(Object.keys(card).toSorted()).toEqual(CARD_KEYS);
    expect(JSON.stringify(response.body)).not.toContain(PRIVATE_NOTES);
    expect(JSON.stringify(response.body)).not.toContain(owner.userId);
  });

  it('lists the cards of a column in creation order', async () => {
    await createCard(owner, 'First');
    await createCard(owner, 'Second');
    await createCard(owner, 'Third');

    expect(await companiesIn(owner, ApplicationStatus.WISHLIST)).toEqual([
      'First',
      'Second',
      'Third',
    ]);
  });

  it('reflects a move inside a column', async () => {
    await createCard(owner, 'First');
    await createCard(owner, 'Second');
    const third = await createCard(owner, 'Third');

    await moveCard(owner, third, ApplicationStatus.WISHLIST, 0);

    expect(await companiesIn(owner, ApplicationStatus.WISHLIST)).toEqual([
      'Third',
      'First',
      'Second',
    ]);
  });

  it('reflects a move to another column in both columns', async () => {
    const first = await createCard(owner, 'First');
    await createCard(owner, 'Second');
    await createCard(owner, 'Applied', ApplicationStatus.APPLIED);

    await moveCard(owner, first, ApplicationStatus.APPLIED, 0);

    expect(await companiesIn(owner, ApplicationStatus.WISHLIST)).toEqual([
      'Second',
    ]);
    expect(await companiesIn(owner, ApplicationStatus.APPLIED)).toEqual([
      'First',
      'Applied',
    ]);
  });

  it('never shows the cards of another user', async () => {
    const other = await registerUser(app, OTHER_EMAIL);
    await createCard(owner, 'Owner card');
    await createCard(other, 'Other card', ApplicationStatus.OFFER);

    const ownerBoard = await getBoard(owner);
    const otherBoard = await getBoard(other);

    expect(await companiesIn(owner, ApplicationStatus.WISHLIST)).toEqual([
      'Owner card',
    ]);
    expect(await companiesIn(owner, ApplicationStatus.OFFER)).toEqual([]);
    expect(await companiesIn(other, ApplicationStatus.WISHLIST)).toEqual([]);
    expect(await companiesIn(other, ApplicationStatus.OFFER)).toEqual([
      'Other card',
    ]);
    expect(JSON.stringify(ownerBoard.body)).not.toContain('Other card');
    expect(JSON.stringify(otherBoard.body)).not.toContain('Owner card');
  });

  it('returns the public logo address of a card with a stored logo key and null for the others', async () => {
    const withLogo = await createCard(owner, 'Acme Corp');
    const withoutLogo = await createCard(owner, 'Globex');
    await dataSource
      .getRepository(Application)
      .update({ id: withLogo }, { logoKey: LOGO_KEY });

    const response = await getBoard(owner);

    const cards: { id: string; logoUrl: string | null }[] =
      response.body.columns.flatMap(
        (column: { cards: { id: string; logoUrl: string | null }[] }) =>
          column.cards,
      );
    expect(cards.find(({ id }) => id === withLogo)?.logoUrl).toBe(LOGO_URL);
    expect(cards.find(({ id }) => id === withoutLogo)?.logoUrl).toBeNull();
  });

  it('sends the same number of SQL queries for a board of 20 cards with contacts as for a board of 2', async () => {
    const [first] = await seeder.seedColumn(
      owner.userId,
      ApplicationStatus.WISHLIST,
      ['A'],
    );
    await seeder.seedColumn(owner.userId, ApplicationStatus.APPLIED, ['B']);
    await seedContacts([first.id], 1);
    const queriesForTwoCards = await countQueriesOfGetBoard(owner);
    const more = await seeder.seedColumn(
      owner.userId,
      ApplicationStatus.INTERVIEW,
      Array.from({ length: 18 }, (_, index) => `Card ${index}`),
    );
    await seedContacts(
      more.map(({ id }) => id),
      3,
    );

    const queriesForTwentyCards = await countQueriesOfGetBoard(owner);

    expect(queriesForTwoCards).toBeGreaterThan(0);
    expect(queriesForTwentyCards).toBe(queriesForTwoCards);
  });
});
