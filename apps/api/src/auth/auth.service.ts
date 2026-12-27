import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, type Repository } from 'typeorm';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import type { UserResponseDto } from '@/users/dto/user-response.dto.js';
import { UserMapper } from '@/users/mappers/user.mapper.js';
import { UsersService } from '@/users/users.service.js';
import { AccessTokenService } from './access-token.service.js';
import { MS_PER_SECOND, USER_AGENT_MAX_LENGTH } from './auth.constants.js';
import { Session } from './entities/session.entity.js';
import { AuthFailureReason } from './enums/auth-failure-reason.enum.js';
import { EmailAlreadyRegisteredException } from './exceptions/email-already-registered.exception.js';
import { InvalidAccessTokenException } from './exceptions/invalid-access-token.exception.js';
import { InvalidCredentialsException } from './exceptions/invalid-credentials.exception.js';
import { InvalidRefreshTokenException } from './exceptions/invalid-refresh-token.exception.js';
import type { ClientInfo } from './interfaces/client-info.interface.js';
import type { DeletedSessionRow } from './interfaces/deleted-session-row.interface.js';
import type { Credentials } from './interfaces/credentials.interface.js';
import type { IssuedSession } from './interfaces/issued-session.interface.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

/**
 * Registration, login, refresh token rotation, logout and the current user.
 *
 * Sessions have an absolute lifetime (`REFRESH_TOKEN_TTL_SECONDS`, set at login and
 * never extended). Auth events are logged with user and session ids only: never the
 * email, password, tokens, user agent or IP address.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Session)
    private readonly sessions: Repository<Session>,
    private readonly users: UsersService,
    private readonly userMapper: UserMapper,
    private readonly passwordHasher: PasswordHasher,
    private readonly accessTokens: AccessTokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Creates an account and its first session in one transaction.
   *
   * @param credentials - Email and password of the new account.
   * @param client - User agent and IP stored with the session.
   * @returns Access and refresh tokens of the new session.
   * @throws EmailAlreadyRegisteredException when the email is taken, also when a
   * concurrent registration wins the race.
   */
  async register(
    credentials: Credentials,
    client: ClientInfo,
  ): Promise<IssuedSession> {
    const email = this.users.normalizeEmail(credentials.email);
    // Hashing is slow, so it happens before the transaction opens.
    const passwordHash = await this.passwordHasher.hash(credentials.password);
    const refreshToken = this.refreshTokens.generate();
    const expiresAt = this.sessionExpiry();

    const { userId, sessionId } = await this.createAccount(
      email,
      passwordHash,
      this.sessionValues(refreshToken, expiresAt, client),
    );
    this.logger.log({ msg: 'user registered', userId, sessionId });
    return this.issueSession(userId, sessionId, refreshToken, expiresAt);
  }

  /**
   * Opens a session for valid credentials. An unknown email and a wrong password give
   * the same exception after the same argon2 work, so neither the response nor its
   * timing reveals whether the account exists.
   *
   * @param credentials - Submitted email and password.
   * @param client - User agent and IP stored with the session.
   * @returns Access and refresh tokens of the new session.
   * @throws InvalidCredentialsException when the email or the password is wrong.
   */
  async login(
    credentials: Credentials,
    client: ClientInfo,
  ): Promise<IssuedSession> {
    const user = await this.users.findByEmail(credentials.email);
    if (user === null) {
      await this.passwordHasher.verifyDummy(credentials.password);
      this.logger.warn({
        msg: 'login failed',
        reason: AuthFailureReason.UNKNOWN_EMAIL,
      });
      throw new InvalidCredentialsException();
    }
    const valid = await this.passwordHasher.verify(
      user.passwordHash,
      credentials.password,
    );
    if (!valid) {
      this.logger.warn({
        msg: 'login failed',
        reason: AuthFailureReason.WRONG_PASSWORD,
        userId: user.id,
      });
      throw new InvalidCredentialsException();
    }

    const refreshToken = this.refreshTokens.generate();
    const expiresAt = this.sessionExpiry();
    const values = this.sessionValues(refreshToken, expiresAt, client);
    await this.sessions.insert({ ...values, userId: user.id });
    this.logger.log({
      msg: 'user logged in',
      userId: user.id,
      sessionId: values.id,
    });
    return this.issueSession(user.id, values.id, refreshToken, expiresAt);
  }

  /**
   * Rotates a refresh token: the session gets a new token and the old one stops
   * working at once. The swap is one conditional UPDATE, so of two concurrent
   * refreshes with the same token only one succeeds. The session end does not move.
   *
   * @param refreshToken - Token from the cookie, if any.
   * @returns A new access token and the new refresh token.
   * @throws InvalidRefreshTokenException when the token is missing, unknown, already
   * rotated or its session expired (the expired session is deleted).
   */
  async refresh(refreshToken: string | undefined): Promise<IssuedSession> {
    if (refreshToken === undefined || refreshToken.length === 0) {
      throw this.rejectRefresh(AuthFailureReason.MISSING_REFRESH_TOKEN);
    }
    const currentHash = this.refreshTokens.hash(refreshToken);
    const session = await this.sessions.findOneBy({
      refreshTokenHash: currentHash,
    });
    // The lookup is already by hash, so the timingSafeEqual check in `matches` is
    // defense in depth required by the MVP plan (constant-time comparison), not the primary check.
    if (
      session === null ||
      !this.refreshTokens.matches(refreshToken, session.refreshTokenHash)
    ) {
      throw this.rejectRefresh(AuthFailureReason.UNKNOWN_REFRESH_TOKEN);
    }
    const now = new Date();
    if (session.expiresAt.getTime() <= now.getTime()) {
      await this.sessions.delete({ id: session.id });
      throw this.rejectRefresh(AuthFailureReason.SESSION_EXPIRED, session);
    }

    const nextToken = this.refreshTokens.generate();
    const result = await this.sessions.update(
      {
        id: session.id,
        refreshTokenHash: currentHash,
        expiresAt: MoreThan(now),
      },
      {
        refreshTokenHash: this.refreshTokens.hash(nextToken),
        previousRefreshTokenHash: currentHash,
        lastUsedAt: now,
      },
    );
    if (result.affected !== 1) {
      throw this.rejectRefresh(AuthFailureReason.ROTATION_CONFLICT, session);
    }
    return this.issueSession(
      session.userId,
      session.id,
      nextToken,
      session.expiresAt,
    );
  }

  /**
   * Ends the session that owns the refresh token, matching either its current hash or
   * the hash it had before the last rotation. So a token that was rotated once still
   * ends the session, even when the client logs out with the token it held just before
   * a refresh. An older token (rotated twice or more) is a no-op. There is no expiry
   * check: an expired session whose row still exists is deleted too. It never fails: a
   * missing or unknown token (already logged out, or its row is gone) is a no-op, so
   * repeating it is harmless and the caller learns nothing about the token. The access
   * token stays valid until it expires (tokens are stateless).
   *
   * @param refreshToken - Token from the cookie, if any.
   */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken === undefined || refreshToken.length === 0) {
      return;
    }
    // One statement deletes by either hash and returns the row. If a refresh holds the
    // row lock, this DELETE waits and PostgreSQL re-checks the WHERE against the row's
    // new version (READ COMMITTED). That version keeps the token's hash as its previous
    // hash, so the session still ends.
    const result = await this.sessions
      .createQueryBuilder()
      .delete()
      .from(Session)
      .where(
        'refresh_token_hash = :refreshTokenHash OR previous_refresh_token_hash = :refreshTokenHash',
        {
          refreshTokenHash: this.refreshTokens.hash(refreshToken),
        },
      )
      .returning(['id', 'user_id'])
      .execute();
    const deleted = this.firstDeletedSession(result.raw);
    if (deleted === undefined) {
      this.logger.debug({ msg: 'logout without a known session' });
      return;
    }
    this.logger.log({
      msg: 'user logged out',
      userId: deleted.user_id,
      sessionId: deleted.id,
    });
  }

  /**
   * Returns the public view of the caller's account.
   *
   * @param userId - Id from the access token.
   * @returns The user DTO.
   * @throws InvalidAccessTokenException when the account no longer exists.
   */
  async getCurrentUser(userId: string): Promise<UserResponseDto> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new InvalidAccessTokenException();
    }
    return this.userMapper.toResponse(user);
  }

  /** Inserts the user and the session atomically; maps a lost race to a conflict. */
  private async createAccount(
    email: string,
    passwordHash: string,
    session: Omit<Session, 'userId' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<{ userId: string; sessionId: string }> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        if (await this.users.existsByEmail(manager, email)) {
          throw new EmailAlreadyRegisteredException();
        }
        const userId = await this.users.create(manager, email, passwordHash);
        await manager.insert(Session, { ...session, userId });
        return { userId, sessionId: session.id };
      });
    } catch (error: unknown) {
      // Only the email constraint means "taken"; any other violation is a bug.
      if (this.users.isDuplicateEmail(error)) {
        throw new EmailAlreadyRegisteredException();
      }
      throw error;
    }
  }

  /** Column values of a new session, with a fresh id and the hash of its token. */
  private sessionValues(
    refreshToken: string,
    expiresAt: Date,
    client: ClientInfo,
  ): Omit<Session, 'userId' | 'createdAt' | 'lastUsedAt'> {
    return {
      id: randomUUID(),
      refreshTokenHash: this.refreshTokens.hash(refreshToken),
      previousRefreshTokenHash: null,
      expiresAt,
      userAgent: client.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
      ip: client.ip ?? null,
    };
  }

  /** Absolute end of a session opened now. */
  private sessionExpiry(): Date {
    const ttlSeconds = this.config.get('REFRESH_TOKEN_TTL_SECONDS', {
      infer: true,
    });
    return new Date(Date.now() + ttlSeconds * MS_PER_SECOND);
  }

  /** Reads the first row of a `DELETE ... RETURNING id, user_id` result, if any. */
  private firstDeletedSession(raw: unknown): DeletedSessionRow | undefined {
    if (!Array.isArray(raw) || raw.length === 0) {
      return undefined;
    }
    const row: unknown = raw[0];
    const id: unknown = Reflect.get(Object(row), 'id');
    const userId: unknown = Reflect.get(Object(row), 'user_id');
    return typeof id === 'string' && typeof userId === 'string'
      ? { id, user_id: userId }
      : undefined;
  }

  /** Signs the access token and bundles it with the refresh token. */
  private async issueSession(
    userId: string,
    sessionId: string,
    refreshToken: string,
    refreshTokenExpiresAt: Date,
  ): Promise<IssuedSession> {
    const { accessToken, expiresIn } = await this.accessTokens.issue(
      userId,
      sessionId,
    );
    return { accessToken, expiresIn, refreshToken, refreshTokenExpiresAt };
  }

  /**
   * Logs a rejected refresh and returns the exception to throw. A missing cookie is
   * routine for signed-out visitors, so it is logged at DEBUG; the other reasons can
   * point to replay or misuse and are logged at WARN.
   */
  private rejectRefresh(
    reason: AuthFailureReason,
    session?: Session,
  ): InvalidRefreshTokenException {
    const level =
      reason === AuthFailureReason.MISSING_REFRESH_TOKEN ? 'debug' : 'warn';
    this.logger[level]({
      msg: 'refresh rejected',
      reason,
      userId: session?.userId,
      sessionId: session?.id,
    });
    return new InvalidRefreshTokenException();
  }
}
