import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { User } from './entities/user.entity.js';

/** Reads user accounts. Account creation happens in the auth flow, inside its transaction. */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Pick<Repository<User>, 'findOneBy'>,
  ) {}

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
   * Finds a user by email. Emails are stored lowercase, so the lookup uses the
   * trimmed, lowercase form and matches regardless of the caller's casing.
   *
   * @param email - Email as entered by the user.
   * @returns The user, or `null` when no account uses this email.
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email: email.trim().toLowerCase() });
  }
}
