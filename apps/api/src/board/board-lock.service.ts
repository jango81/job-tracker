import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ResourceNotFoundException } from '@/exceptions/generic/resource-not-found.exception.js';
import { UsersService } from '@/users/users.service.js';

/**
 * The per-user board lock. Every board write (create, delete and move of an application)
 * takes it as the first statement of its transaction, so the writes of one user run one
 * after another. The query itself belongs to `UsersService`, which owns the `users`
 * table; this service gives the lock its domain meaning and error.
 */
@Injectable()
export class BoardLockService {
  constructor(private readonly users: UsersService) {}

  /**
   * Takes the user's board lock inside a transaction; it is held until the transaction
   * commits or rolls back.
   *
   * Lock ordering: every board write takes this lock first, before it reads or changes
   * any application row, so two board writes can never deadlock each other.
   *
   * @param manager - Entity manager of the running transaction (outside a transaction
   *   the lock would be released at once).
   * @param userId - Id of the user whose board changes.
   * @throws ResourceNotFoundException when the user no longer exists.
   */
  async lock(manager: EntityManager, userId: string): Promise<void> {
    if (!(await this.users.lockForBoardChange(manager, userId))) {
      throw new ResourceNotFoundException('The account no longer exists.');
    }
  }
}
