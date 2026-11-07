import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { EmailNormalizer } from '@/common/utils/email-normalizer.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import { User } from './entities/user.entity.js';
import { USERS_EMAIL_UNIQUE_CONSTRAINT } from './users.constants.js';

/**
 * User accounts: lookups, and creation inside a caller's transaction (registration
 * creates the user and its first session atomically).
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Pick<Repository<User>, 'findOneBy'>,
    private readonly emailNormalizer: EmailNormalizer,
    private readonly databaseErrors: PostgresErrorInspector,
  ) {}

  /**
   * Brings an email into its stored form (see `EmailNormalizer`), so two spellings
   * of one address are one account.
   *
   * @param email - Email as entered by the user.
   * @returns The trimmed, lowercase email.
   */
  normalizeEmail(email: string): string {
    return this.emailNormalizer.normalize(email);
  }

  /**
   * Finds a user by id.
   *
   * @param id - User id.
   * @returns The user, or `null` when no user has this id.
   */
  async findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  /**
   * Finds a user by email, matching regardless of the caller's casing.
   *
   * @param email - Email as entered by the user.
   * @returns The user, or `null` when no account uses this email.
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email: this.normalizeEmail(email) });
  }

  /**
   * Checks inside a transaction whether an account uses the email.
   *
   * @param manager - Entity manager of the running transaction.
   * @param email - Email in its stored (normalized) form.
   * @returns `true` when the email is taken.
   */
  async existsByEmail(manager: EntityManager, email: string): Promise<boolean> {
    return manager.exists(User, { where: { email } });
  }

  /**
   * Creates a user inside a transaction. A concurrent registration of the same email
   * fails with the unique violation of `UQ_users_email`, which the caller recognizes
   * with `isDuplicateEmail`.
   *
   * @param manager - Entity manager of the running transaction.
   * @param email - Email in its stored (normalized) form.
   * @param passwordHash - argon2id hash of the password.
   * @returns The id of the new user.
   */
  async create(
    manager: EntityManager,
    email: string,
    passwordHash: string,
  ): Promise<string> {
    const id = randomUUID();
    await manager.insert(User, { id, email, passwordHash });
    return id;
  }

  /**
   * Locks the user's row for a change of the board order, inside a transaction. Every
   * board write of one user (create, delete and, from phase 7, move) takes this lock,
   * so they run one after another. Locking the affected application rows is not
   * enough: an empty column has no rows to lock, so two concurrent inserts into it
   * would both pick `board_order` 0.
   *
   * The lock is `FOR NO KEY UPDATE`, not `FOR UPDATE`: it does not conflict with the
   * `FOR KEY SHARE` lock that PostgreSQL takes on the user row for foreign key checks,
   * so inserting a session (a login of the same user) is not blocked by a board write.
   *
   * Lock ordering: every board write takes this lock first, before it reads or
   * changes any application row, so two board writes can never deadlock each other.
   * The lock is held until the transaction ends.
   *
   * @param manager - Entity manager of the running transaction (the lock lasts until
   *   it commits or rolls back; outside a transaction it would be released at once).
   * @param userId - Id of the user whose board changes.
   * @returns `true` when the row is locked; `false` when the user no longer exists.
   */
  async lockForBoardChange(
    manager: EntityManager,
    userId: string,
  ): Promise<boolean> {
    const user = await manager.findOne(User, {
      where: { id: userId },
      select: { id: true },
      lock: { mode: 'for_no_key_update' },
    });
    return user !== null;
  }

  /**
   * Tells whether an error from `create` means that the email is already taken: a
   * unique violation of `UQ_users_email`. Any other violation is not a duplicate email.
   *
   * @param error - Any value thrown while creating a user.
   */
  isDuplicateEmail(error: unknown): boolean {
    return this.databaseErrors.isUniqueViolationOf(
      error,
      USERS_EMAIL_UNIQUE_CONSTRAINT,
    );
  }
}
