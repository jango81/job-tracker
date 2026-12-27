import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import {
  SESSIONS_PREVIOUS_REFRESH_TOKEN_HASH_INDEX,
  SESSIONS_REFRESH_TOKEN_HASH_UNIQUE,
  SESSIONS_USER_FOREIGN_KEY,
  SESSIONS_USER_ID_INDEX,
} from './session.constraints.js';

/**
 * A login session of a user: one refresh token, stored as its SHA-256 hash only.
 * Internal only: never returned from the API. Deleting the user deletes its sessions.
 */
@Entity({ name: 'sessions' })
@Unique(SESSIONS_REFRESH_TOKEN_HASH_UNIQUE, ['refreshTokenHash'])
@Index(SESSIONS_USER_ID_INDEX, ['userId'])
export class Session {
  /**
   * Session id; carried as `sid` in access tokens. Assigned by the app (`randomUUID`
   * in `AuthService`) so the id is known before the insert; the database default
   * `gen_random_uuid()` is only a fallback.
   */
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_sessions' })
  id: string;

  /**
   * Owner of the session. The foreign key names the `User` entity instead of importing
   * it, so the auth module does not depend on the internal files of the users module.
   */
  @Column({ name: 'user_id', type: 'uuid' })
  @ForeignKey('User', { name: SESSIONS_USER_FOREIGN_KEY, onDelete: 'CASCADE' })
  userId: string;

  /** SHA-256 hash of the current refresh token, 64 lowercase hex characters. */
  @Column({ name: 'refresh_token_hash', type: 'char', length: 64 })
  refreshTokenHash: string;

  /**
   * SHA-256 hash of the token the session was last rotated from, 64 lowercase hex
   * characters; `null` if the session has not been rotated since this column was added.
   * Used by logout only, so a client that logs out with the token it held just before a
   * rotation still ends its session. Refresh never accepts this hash.
   */
  @Index(SESSIONS_PREVIOUS_REFRESH_TOKEN_HASH_INDEX)
  @Column({
    name: 'previous_refresh_token_hash',
    type: 'char',
    length: 64,
    nullable: true,
  })
  previousRefreshTokenHash: string | null;

  /** Absolute end of the session; refreshing does not move it. */
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** When the session was created (login or registration). */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** When the refresh token was last rotated. */
  @Column({
    name: 'last_used_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  lastUsedAt: Date;

  /** Client user agent at login, truncated to 512 characters; `null` when absent. */
  @Column({
    name: 'user_agent',
    type: 'varchar',
    length: 512,
    nullable: true,
  })
  userAgent: string | null;

  /** Client IP address at login; `null` when unknown. */
  @Column({ type: 'inet', nullable: true })
  ip: string | null;
}
