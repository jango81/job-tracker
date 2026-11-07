import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { USERS_EMAIL_UNIQUE_CONSTRAINT } from '../users.constants.js';

/**
 * A registered account. Internal only: never returned from the API (see `UserMapper`).
 * The email is stored lowercase; the database rejects any other form.
 */
@Entity({ name: 'users' })
@Unique(USERS_EMAIL_UNIQUE_CONSTRAINT, ['email'])
@Check('CHK_users_email_lowercase', `"email" = lower("email")`)
export class User {
  /**
   * Assigned by the app (`randomUUID` in `UsersService.create`) so the id is known
   * before the insert; the database default `gen_random_uuid()` is only a fallback.
   */
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_users' })
  id: string;

  /** Login email in lowercase; at most 254 characters (RFC 5321 path limit). */
  @Column({ type: 'varchar', length: 254 })
  email: string;

  /** argon2id hash in PHC string format. Never leaves the server. */
  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash: string;

  /** When the account was created. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** When the account was last changed. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
