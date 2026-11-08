import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { buildApplication } from '../../test/builders/application.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { BoardService } from './board.service.js';
import { BoardMapper } from './mappers/board.mapper.js';

/** Statuses in board order, written out so the expectation does not reuse the code under test. */
const BOARD_ORDER = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
];

describe('BoardService.getBoard', () => {
  let service: BoardService;
  let find: ReturnType<typeof vi.fn<Repository<Application>['find']>>;

  beforeEach(async () => {
    find = vi.fn<Repository<Application>['find']>().mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        BoardService,
        BoardMapper,
        { provide: getRepositoryToken(Application), useValue: { find } },
      ],
    }).compile();
    service = moduleRef.get(BoardService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns six empty columns in board order when the user has no cards', async () => {
    const board = await service.getBoard(USER_ID);

    expect(board.columns.map(({ status }) => status)).toEqual(BOARD_ORDER);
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
        boardOrder: 0,
      }),
      buildApplication({
        id: 'middle',
        status: ApplicationStatus.APPLIED,
        boardOrder: 1,
      }),
      buildApplication({
        id: 'bottom',
        status: ApplicationStatus.APPLIED,
        boardOrder: 2,
      }),
    ]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns[1].cards.map(({ id }) => id)).toEqual([
      'top',
      'middle',
      'bottom',
    ]);
  });

  it('keeps the board order of the columns when the database returns the statuses in another order', async () => {
    find.mockResolvedValue([
      buildApplication({ id: 'rejected', status: ApplicationStatus.REJECTED }),
      buildApplication({ id: 'applied', status: ApplicationStatus.APPLIED }),
    ]);

    const board = await service.getBoard(USER_ID);

    expect(board.columns.map(({ status }) => status)).toEqual(BOARD_ORDER);
  });

  it('exposes only the public card fields', async () => {
    find.mockResolvedValue([buildApplication({ notes: 'Private note' })]);

    const board = await service.getBoard(USER_ID);

    expect(Object.keys(board.columns[1].cards[0]).toSorted()).toEqual([
      'company',
      'id',
      'nextStepAt',
      'nextStepLabel',
      'role',
    ]);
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
      nextStepAt: true,
      nextStepLabel: true,
      status: true,
      boardOrder: true,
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
        boardOrder: Math.floor(index / 6),
      }),
    );
    find.mockResolvedValue(cards);

    await service.getBoard(USER_ID);

    expect(find).toHaveBeenCalledTimes(1);
  });
});
