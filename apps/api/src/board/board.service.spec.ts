import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';
import { buildApplication } from '../../test/builders/application.builder.js';
import { buildLogoUrlBuilder } from '../../test/builders/logo.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { BoardService } from './board.service.js';
import type { ContactCountRow } from './interfaces/contact-count-row.interface.js';
import { BoardMapper } from './mappers/board.mapper.js';

/** Statuses in column order, written out so the expectation does not reuse the code under test. */
const COLUMN_ORDER = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
];

/**
 * A fake of the query builder chain of the contact count query. Every chain method
 * returns the builder; `getRawMany` resolves to the rows set by the test.
 */
class FakeContactCountQuery {
  readonly innerJoin = vi.fn(() => this);
  readonly select = vi.fn(() => this);
  readonly addSelect = vi.fn(() => this);
  readonly where = vi.fn(() => this);
  readonly groupBy = vi.fn(() => this);
  readonly getRawMany = vi.fn<() => Promise<ContactCountRow[]>>();

  constructor(rows: ContactCountRow[] = []) {
    this.getRawMany.mockResolvedValue(rows);
  }
}

describe('BoardService.getBoard', () => {
  let service: BoardService;
  let find: ReturnType<typeof vi.fn<Repository<Application>['find']>>;
  let countQuery: FakeContactCountQuery;
  let createQueryBuilder: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    find = vi.fn<Repository<Application>['find']>().mockResolvedValue([]);
    countQuery = new FakeContactCountQuery();
    createQueryBuilder = vi.fn(() => countQuery);
    const moduleRef = await Test.createTestingModule({
      providers: [
        BoardService,
        BoardMapper,
        { provide: LogoUrlBuilder, useValue: buildLogoUrlBuilder() },
        { provide: getRepositoryToken(Application), useValue: { find } },
        {
          provide: getRepositoryToken(RecruiterContact),
          useValue: { createQueryBuilder },
        },
      ],
    }).compile();
    service = moduleRef.get(BoardService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns six empty columns in column order when the user has no cards', async () => {
    const board = await service.getBoard(USER_ID);

    expect(board.columns.map(({ status }) => status)).toEqual(COLUMN_ORDER);
    expect(board.columns.map(({ cards }) => cards)).toEqual([
      [],
      [],
      [],
      [],
      [],
      [],
    ]);
  });

  it('puts every card into the column of its status', async () => {
    find.mockResolvedValue([
      buildApplication({ id: 'wish', status: ApplicationStatus.WISHLIST }),
      buildApplication({ id: 'offer', status: ApplicationStatus.OFFER }),
    ]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns.map(({ cards }) => cards.map(({ id }) => id))).toEqual(
      [['wish'], [], [], [], ['offer'], []],
    );
  });

  it('keeps the query order of the cards inside a column', async () => {
    find.mockResolvedValue([
      buildApplication({
        id: 'top',
        status: ApplicationStatus.APPLIED,
        position: 0,
      }),
      buildApplication({
        id: 'middle',
        status: ApplicationStatus.APPLIED,
        position: 1,
      }),
      buildApplication({
        id: 'bottom',
        status: ApplicationStatus.APPLIED,
        position: 2,
      }),
    ]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns[1].cards.map(({ id }) => id)).toEqual([
      'top',
      'middle',
      'bottom',
    ]);
  });

  it('keeps the column order when the database returns the statuses in another order', async () => {
    find.mockResolvedValue([
      buildApplication({ id: 'rejected', status: ApplicationStatus.REJECTED }),
      buildApplication({ id: 'applied', status: ApplicationStatus.APPLIED }),
    ]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns.map(({ status }) => status)).toEqual(COLUMN_ORDER);
  });

  it('exposes only the public card fields', async () => {
    find.mockResolvedValue([buildApplication({ notes: 'Private note' })]);

    const board = await service.getBoard(USER_ID);

    expect(Object.keys(board.columns[1].cards[0]).toSorted()).toEqual([
      'company',
      'contactCount',
      'id',
      'logoUrl',
      'nextStepAt',
      'nextStepLabel',
      'role',
    ]);
  });

  it('gives a card 0 contacts when its application has no contacts', async () => {
    find.mockResolvedValue([buildApplication({ id: 'lonely' })]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns[1].cards[0].contactCount).toBe(0);
  });

  it('gives every card the contact count of its own application', async () => {
    find.mockResolvedValue([
      buildApplication({ id: 'two', status: ApplicationStatus.APPLIED }),
      buildApplication({ id: 'none', status: ApplicationStatus.OFFER }),
      buildApplication({ id: 'five', status: ApplicationStatus.OFFER }),
    ]);
    countQuery.getRawMany.mockResolvedValue([
      { applicationId: 'five', contactCount: 5 },
      { applicationId: 'two', contactCount: 2 },
    ]);

    const board = await service.getBoard(USER_ID);

    expect(
      board.columns.map(({ cards }) =>
        cards.map(({ id, contactCount }) => ({ id, contactCount })),
      ),
    ).toEqual([
      [],
      [{ id: 'two', contactCount: 2 }],
      [],
      [],
      [
        { id: 'none', contactCount: 0 },
        { id: 'five', contactCount: 5 },
      ],
      [],
    ]);
  });

  it('scopes the contact count query by the user id', async () => {
    await service.getBoard(USER_ID);

    expect(countQuery.where).toHaveBeenCalledWith(
      'application.userId = :userId',
      { userId: USER_ID },
    );
  });

  it('runs the contact count query once regardless of the number of cards', async () => {
    find.mockResolvedValue(
      Array.from({ length: 20 }, (_, index) =>
        buildApplication({ id: `card-${index}` }),
      ),
    );

    await service.getBoard(USER_ID);

    expect(countQuery.getRawMany).toHaveBeenCalledTimes(1);
  });

  it('scopes the query by the user id', async () => {
    await service.getBoard(USER_ID);

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER_ID } }),
    );
  });

  it('does not select the notes, the vacancy link or the owner id', async () => {
    await service.getBoard(USER_ID);

    const [options] = find.mock.calls[0];
    expect(options?.select).toEqual({
      id: true,
      company: true,
      role: true,
      logoKey: true,
      nextStepAt: true,
      nextStepLabel: true,
      status: true,
      position: true,
    });
  });

  // Checks only that the service calls the repository once. It cannot see queries that
  // TypeORM sends for relations; the real query count is guarded by the e2e test
  // `test/board.e2e-spec.ts` (2 cards versus 20 cards).
  it('calls the repository exactly once regardless of the number of cards', async () => {
    const cards = Array.from({ length: 50 }, (_, index) =>
      buildApplication({
        id: `card-${index}`,
        status: Object.values(ApplicationStatus)[index % 6],
        position: Math.floor(index / 6),
      }),
    );
    find.mockResolvedValue(cards);

    await service.getBoard(USER_ID);

    expect(find).toHaveBeenCalledTimes(1);
  });
});
