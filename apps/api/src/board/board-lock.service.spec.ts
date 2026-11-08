import { Test } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { ResourceNotFoundException } from '@/exceptions/generic/resource-not-found.exception.js';
import { UsersService } from '@/users/users.service.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { BoardLockService } from './board-lock.service.js';

describe('BoardLockService', () => {
  let lockForBoardChange: ReturnType<
    typeof vi.fn<UsersService['lockForBoardChange']>
  >;
  let manager: EntityManager;
  let service: BoardLockService;

  beforeEach(async () => {
    lockForBoardChange = vi
      .fn<UsersService['lockForBoardChange']>()
      .mockResolvedValue(true);
    // The manager is only passed through: a real one over a data source that is never
    // connected, so no I/O can happen.
    manager = new EntityManager(new DataSource({ type: 'postgres' }));

    const moduleRef = await Test.createTestingModule({
      providers: [
        BoardLockService,
        { provide: UsersService, useValue: { lockForBoardChange } },
      ],
    }).compile();
    service = moduleRef.get(BoardLockService);
  });

  describe('lock', () => {
    it('locks the user through UsersService with the given manager and user id', async () => {
      await service.lock(manager, USER_ID);

      expect(lockForBoardChange).toHaveBeenCalledExactlyOnceWith(
        manager,
        USER_ID,
      );
    });

    it('resolves when the user row is locked', async () => {
      const lock = service.lock(manager, USER_ID);

      await expect(lock).resolves.toBeUndefined();
    });

    it('throws ResourceNotFoundException when the user no longer exists', async () => {
      lockForBoardChange.mockResolvedValue(false);

      const lock = service.lock(manager, USER_ID);

      await expect(lock).rejects.toThrow(ResourceNotFoundException);
      await expect(lock).rejects.toThrow('The account no longer exists.');
    });
  });
});
