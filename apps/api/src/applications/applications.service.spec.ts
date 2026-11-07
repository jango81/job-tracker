import { Test } from '@nestjs/testing';
import { DataSource, type EntityManager } from 'typeorm';
import { ResourceNotFoundException } from '@/exceptions/generic/resource-not-found.exception.js';
import { UsersService } from '@/users/users.service.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
  buildApplication,
} from '../../test/builders/application.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { ApplicationsService } from './applications.service.js';
import { BoardOrderService } from './board-order.service.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationStatus } from './enums/application-status.enum.js';
import { ApplicationMapper } from './mappers/application.mapper.js';

/** Position that the fake `BoardOrderService` hands out. */
const NEXT_POSITION = 4;

/** The smallest valid create body. */
const MINIMAL_DTO = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

describe('ApplicationsService.create', () => {
  let service: ApplicationsService;
  let manager: {
    insert: ReturnType<typeof vi.fn<EntityManager['insert']>>;
    findOneByOrFail: ReturnType<typeof vi.fn>;
  };
  let lockForBoardChange: ReturnType<
    typeof vi.fn<UsersService['lockForBoardChange']>
  >;
  let nextPosition: ReturnType<typeof vi.fn<BoardOrderService['nextPosition']>>;

  beforeEach(async () => {
    manager = {
      insert: vi.fn<EntityManager['insert']>(),
      findOneByOrFail: vi.fn().mockResolvedValue(buildApplication()),
    };
    lockForBoardChange = vi
      .fn<UsersService['lockForBoardChange']>()
      .mockResolvedValue(true);
    nextPosition = vi
      .fn<BoardOrderService['nextPosition']>()
      .mockResolvedValue(NEXT_POSITION);
    const transaction = vi.fn(
      async (work: (transactionManager: typeof manager) => Promise<unknown>) =>
        work(manager),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        ApplicationMapper,
        { provide: DataSource, useValue: { transaction } },
        { provide: UsersService, useValue: { lockForBoardChange } },
        { provide: BoardOrderService, useValue: { nextPosition } },
      ],
    }).compile();
    service = moduleRef.get(ApplicationsService);
  });

  it('creates the application in the wishlist column when no status is given', async () => {
    await service.create(USER_ID, MINIMAL_DTO);

    expect(manager.insert).toHaveBeenCalledWith(
      Application,
      expect.objectContaining({ status: ApplicationStatus.WISHLIST }),
    );
  });

  it('places the application at the position from BoardOrderService', async () => {
    await service.create(USER_ID, {
      ...MINIMAL_DTO,
      status: ApplicationStatus.OFFER,
    });

    expect(manager.insert).toHaveBeenCalledWith(
      Application,
      expect.objectContaining({
        userId: USER_ID,
        status: ApplicationStatus.OFFER,
        boardOrder: NEXT_POSITION,
      }),
    );
  });

  it('stores unset optional fields as null', async () => {
    await service.create(USER_ID, MINIMAL_DTO);

    expect(manager.insert).toHaveBeenCalledWith(
      Application,
      expect.objectContaining({
        vacancyUrl: null,
        nextStepAt: null,
        nextStepLabel: null,
        notes: null,
      }),
    );
  });

  it('converts nextStepAt to the same moment as a Date', async () => {
    await service.create(USER_ID, {
      ...MINIMAL_DTO,
      nextStepAt: '2026-11-20T14:00:00+01:00',
    });

    expect(manager.insert).toHaveBeenCalledWith(
      Application,
      expect.objectContaining({
        nextStepAt: new Date('2026-11-20T13:00:00.000Z'),
      }),
    );
  });

  it('writes a status history entry from null to the initial status', async () => {
    await service.create(USER_ID, {
      ...MINIMAL_DTO,
      status: ApplicationStatus.APPLIED,
    });

    expect(manager.insert).toHaveBeenCalledWith(
      StatusHistoryEntry,
      expect.objectContaining({
        fromStatus: null,
        toStatus: ApplicationStatus.APPLIED,
      }),
    );
  });

  it('links the history entry to the inserted application', async () => {
    await service.create(USER_ID, MINIMAL_DTO);

    const [[, application], [, entry]] = manager.insert.mock.calls;
    const applicationId: unknown = Reflect.get(application, 'id');
    expect(entry).toMatchObject({ applicationId });
  });

  it('returns the reloaded application as a response DTO without the owner id', async () => {
    const created = await service.create(USER_ID, MINIMAL_DTO);

    expect(created).toMatchObject({
      company: APPLICATION_COMPANY,
      role: APPLICATION_ROLE,
    });
    expect(created).not.toHaveProperty('userId');
  });

  it('throws ResourceNotFoundException and inserts nothing when the user no longer exists', async () => {
    lockForBoardChange.mockResolvedValue(false);

    const create = service.create(USER_ID, MINIMAL_DTO);

    await expect(create).rejects.toThrow(ResourceNotFoundException);
    expect(manager.insert).not.toHaveBeenCalled();
  });
});
