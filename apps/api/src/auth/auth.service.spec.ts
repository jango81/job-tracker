import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  DataSource,
  MoreThan,
  QueryFailedError,
  type EntityManager,
  type Repository,
} from 'typeorm';
import { EmailNormalizer } from '@/common/utils/email-normalizer.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import { User } from '@/users/entities/user.entity.js';
import { UserMapper } from '@/users/mappers/user.mapper.js';
import { UsersService } from '@/users/users.service.js';
import {
  buildSession,
  SESSION_EXPIRES_AT,
  SESSION_ID,
} from '../../test/builders/session.builder.js';
import {
  buildUser,
  USER_CREATED_AT,
  USER_EMAIL,
  USER_ID,
} from '../../test/builders/user.builder.js';
import { AccessTokenService } from './access-token.service.js';
import { PASSWORD_HASHING_OPTIONS } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { Session } from './entities/session.entity.js';
import { AuthFailureReason } from './enums/auth-failure-reason.enum.js';
import { EmailAlreadyRegisteredException } from './exceptions/email-already-registered.exception.js';
import { InvalidAccessTokenException } from './exceptions/invalid-access-token.exception.js';
import { InvalidCredentialsException } from './exceptions/invalid-credentials.exception.js';
import { InvalidRefreshTokenException } from './exceptions/invalid-refresh-token.exception.js';
import { JwtConfigFactory } from './jwt-config.factory.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

const PASSWORD = 'correct horse battery staple';
const WRONG_PASSWORD = 'correct horse battery stapler';
const MIXED_CASE_EMAIL = '  Jane.Doe@Example.COM ';
const ACCESS_TTL_SECONDS = 900;
/** 30 days. */
const REFRESH_TTL_SECONDS = 2_592_000;
const NOW = new Date('2026-03-01T12:00:00.000Z');
/** NOW plus REFRESH_TTL_SECONDS. */
const SESSION_END = new Date('2026-03-31T12:00:00.000Z');
const CLIENT = { userAgent: 'Mozilla/5.0 (test)', ip: '203.0.113.7' };
const REFRESH_TOKEN = 'current-refresh-token';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Unique constraint on `users.email`. */
const EMAIL_CONSTRAINT = 'UQ_users_email';
/** Another unique constraint touched by registration; its violation is a bug. */
const SESSION_TOKEN_CONSTRAINT = 'UQ_sessions_refresh_token_hash';

/** A driver error as TypeORM reports a unique violation of `constraint`. */
function buildUniqueViolation(constraint: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('duplicate key'), { code: '23505', constraint }),
  );
}

describe('AuthService', () => {
  const refreshTokens = new RefreshTokenService();
  let service: AuthService;
  let passwordHasher: PasswordHasher;
  let manager: {
    exists: ReturnType<typeof vi.fn<EntityManager['exists']>>;
    insert: ReturnType<typeof vi.fn<EntityManager['insert']>>;
  };
  let transaction: ReturnType<typeof vi.fn>;
  let sessions: {
    findOneBy: ReturnType<typeof vi.fn<Repository<Session>['findOneBy']>>;
    insert: ReturnType<typeof vi.fn<Repository<Session>['insert']>>;
    update: ReturnType<typeof vi.fn<Repository<Session>['update']>>;
    delete: ReturnType<typeof vi.fn<Repository<Session>['delete']>>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let deleteSessionRows: ReturnType<
    typeof vi.fn<() => Promise<{ raw: unknown[] }>>
  >;
  let deleteWhere: ReturnType<typeof vi.fn<(...args: unknown[]) => void>>;
  let findUserBy: ReturnType<typeof vi.fn<Repository<User>['findOneBy']>>;
  let warn: ReturnType<typeof vi.spyOn>;
  let debug: ReturnType<typeof vi.spyOn>;
  let info: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    info = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    debug = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    manager = {
      exists: vi.fn<EntityManager['exists']>().mockResolvedValue(false),
      insert: vi.fn<EntityManager['insert']>(),
    };
    transaction = vi.fn(
      async (work: (transactionManager: typeof manager) => Promise<unknown>) =>
        work(manager),
    );
    sessions = {
      findOneBy: vi.fn<Repository<Session>['findOneBy']>(),
      insert: vi.fn<Repository<Session>['insert']>(),
      update: vi.fn<Repository<Session>['update']>(),
      delete: vi.fn<Repository<Session>['delete']>(),
      createQueryBuilder: vi.fn(),
    };
    // Fake of `.delete().from().where().returning().execute()`; the rows it resolves
    // with are the raw `RETURNING` rows.
    deleteSessionRows = vi
      .fn<() => Promise<{ raw: unknown[] }>>()
      .mockResolvedValue({ raw: [] });
    deleteWhere = vi.fn<(...args: unknown[]) => void>();
    const deleteBuilder = {
      delete: () => deleteBuilder,
      from: () => deleteBuilder,
      where: (...args: unknown[]) => {
        deleteWhere(...args);
        return deleteBuilder;
      },
      returning: () => deleteBuilder,
      execute: deleteSessionRows,
    };
    sessions.createQueryBuilder.mockReturnValue(deleteBuilder);
    findUserBy = vi.fn<Repository<User>['findOneBy']>().mockResolvedValue(null);
    const config = new ConfigService<EnvironmentVariables, true>({
      JWT_ACCESS_SECRET: 'unit-test-secret-that-is-at-least-32-chars',
      JWT_ACCESS_TTL_SECONDS: ACCESS_TTL_SECONDS,
      REFRESH_TOKEN_TTL_SECONDS: REFRESH_TTL_SECONDS,
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        UsersService,
        UserMapper,
        EmailNormalizer,
        PasswordHasher,
        AccessTokenService,
        {
          provide: PostgresErrorInspector,
          useValue: new PostgresErrorInspector(),
        },
        { provide: RefreshTokenService, useValue: refreshTokens },
        { provide: ConfigService, useValue: config },
        {
          provide: JwtService,
          useValue: new JwtService(
            new JwtConfigFactory(config).createJwtOptions(),
          ),
        },
        {
          provide: PASSWORD_HASHING_OPTIONS,
          useValue: { memoryCost: 1024, timeCost: 1, parallelism: 1 },
        },
        { provide: DataSource, useValue: { transaction } },
        { provide: getRepositoryToken(Session), useValue: sessions },
        {
          provide: getRepositoryToken(User),
          useValue: { findOneBy: findUserBy },
        },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
    passwordHasher = moduleRef.get(PasswordHasher);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('register', () => {
    it('creates the user and its session in one transaction', async () => {
      const issued = await service.register(
        { email: MIXED_CASE_EMAIL, password: PASSWORD },
        CLIENT,
      );

      expect(transaction).toHaveBeenCalledTimes(1);
      const [userInsert, sessionInsert] = manager.insert.mock.calls;
      expect(userInsert[0]).toBe(User);
      expect(userInsert[1]).toMatchObject({
        email: USER_EMAIL,
        passwordHash: expect.stringMatching(/^\$argon2id\$/),
      });
      expect(sessionInsert[0]).toBe(Session);
      expect(sessionInsert[1]).toMatchObject({
        userId: Reflect.get(userInsert[1], 'id'),
        refreshTokenHash: refreshTokens.hash(issued.refreshToken),
        userAgent: CLIENT.userAgent,
        ip: CLIENT.ip,
      });
    });

    it('ends the session REFRESH_TOKEN_TTL_SECONDS from now', async () => {
      const issued = await service.register(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      expect(issued.refreshTokenExpiresAt).toEqual(SESSION_END);
      expect(issued.expiresIn).toBe(ACCESS_TTL_SECONDS);
    });

    it('truncates a long user agent to 512 characters', async () => {
      await service.register(
        { email: USER_EMAIL, password: PASSWORD },
        { userAgent: 'x'.repeat(600) },
      );

      expect(manager.insert.mock.calls[1][1]).toMatchObject({
        userAgent: 'x'.repeat(512),
        ip: null,
      });
    });

    it('throws EmailAlreadyRegisteredException and inserts nothing when the email is taken', async () => {
      manager.exists.mockResolvedValue(true);

      const register = service.register(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      await expect(register).rejects.toBeInstanceOf(
        EmailAlreadyRegisteredException,
      );
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('throws EmailAlreadyRegisteredException when a concurrent registration wins the race', async () => {
      manager.insert.mockRejectedValue(buildUniqueViolation(EMAIL_CONSTRAINT));

      const register = service.register(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      await expect(register).rejects.toBeInstanceOf(
        EmailAlreadyRegisteredException,
      );
    });

    it('rethrows a unique violation of any other constraint unchanged', async () => {
      const violation = buildUniqueViolation(SESSION_TOKEN_CONSTRAINT);
      manager.insert.mockRejectedValue(violation);

      const register = service.register(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      await expect(register).rejects.toBe(violation);
    });
  });

  describe('login', () => {
    it('throws InvalidCredentialsException for an unknown email after verifying the dummy hash', async () => {
      const verifyDummy = vi.spyOn(passwordHasher, 'verifyDummy');

      const login = service.login(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      await expect(login).rejects.toBeInstanceOf(InvalidCredentialsException);
      expect(verifyDummy).toHaveBeenCalledWith(PASSWORD);
    });

    it('throws the same InvalidCredentialsException for a wrong password', async () => {
      findUserBy.mockResolvedValue(
        buildUser({ passwordHash: await passwordHasher.hash(PASSWORD) }),
      );

      const login = service.login(
        { email: USER_EMAIL, password: WRONG_PASSWORD },
        CLIENT,
      );

      await expect(login).rejects.toMatchObject({
        constructor: InvalidCredentialsException,
        detail: 'Invalid email or password.',
      });
    });

    it('logs a failed login without the email or the password', async () => {
      await service
        .login({ email: USER_EMAIL, password: PASSWORD }, CLIENT)
        .catch(() => undefined);

      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).not.toContain(USER_EMAIL);
      expect(logged).not.toContain(PASSWORD);
    });

    it('opens a session for the user with valid credentials', async () => {
      findUserBy.mockResolvedValue(
        buildUser({ passwordHash: await passwordHasher.hash(PASSWORD) }),
      );

      const issued = await service.login(
        { email: USER_EMAIL, password: PASSWORD },
        CLIENT,
      );

      expect(sessions.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expect.stringMatching(UUID_PATTERN),
          userId: USER_ID,
          refreshTokenHash: refreshTokens.hash(issued.refreshToken),
          expiresAt: SESSION_END,
        }),
      );
      expect(issued.refreshTokenExpiresAt).toEqual(SESSION_END);
    });
  });

  describe('refresh', () => {
    it('logs a missing refresh token at debug level, not as a warning', async () => {
      const refresh = service.refresh(undefined);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
      expect(debug).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: AuthFailureReason.MISSING_REFRESH_TOKEN,
        }),
      );
      expect(warn).not.toHaveBeenCalled();
    });

    it('logs an unknown refresh token as a warning', async () => {
      sessions.findOneBy.mockResolvedValue(null);

      const refresh = service.refresh(REFRESH_TOKEN);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: AuthFailureReason.UNKNOWN_REFRESH_TOKEN,
        }),
      );
    });

    it('throws InvalidRefreshTokenException when no token was sent', async () => {
      const refresh = service.refresh(undefined);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
    });

    it('throws InvalidRefreshTokenException for an unknown token', async () => {
      sessions.findOneBy.mockResolvedValue(null);

      const refresh = service.refresh(REFRESH_TOKEN);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
    });

    it('deletes an expired session and throws InvalidRefreshTokenException', async () => {
      sessions.findOneBy.mockResolvedValue(
        buildSession({
          refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN),
          expiresAt: NOW,
        }),
      );

      const refresh = service.refresh(REFRESH_TOKEN);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
      expect(sessions.delete).toHaveBeenCalledWith({ id: SESSION_ID });
    });

    it('throws InvalidRefreshTokenException when the conditional update changes no row', async () => {
      sessions.findOneBy.mockResolvedValue(
        buildSession({ refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN) }),
      );
      sessions.update.mockResolvedValue({
        affected: 0,
        raw: [],
        generatedMaps: [],
      });

      const refresh = service.refresh(REFRESH_TOKEN);

      await expect(refresh).rejects.toBeInstanceOf(
        InvalidRefreshTokenException,
      );
    });

    it('swaps the token hash only if it is still the current one and the session is live', async () => {
      sessions.findOneBy.mockResolvedValue(
        buildSession({ refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN) }),
      );
      sessions.update.mockResolvedValue({
        affected: 1,
        raw: [],
        generatedMaps: [],
      });

      const issued = await service.refresh(REFRESH_TOKEN);

      expect(sessions.update).toHaveBeenCalledWith(
        {
          id: SESSION_ID,
          refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN),
          expiresAt: MoreThan(NOW),
        },
        {
          refreshTokenHash: refreshTokens.hash(issued.refreshToken),
          previousRefreshTokenHash: refreshTokens.hash(REFRESH_TOKEN),
          lastUsedAt: NOW,
        },
      );
    });

    it('returns a new refresh token and keeps the session end', async () => {
      sessions.findOneBy.mockResolvedValue(
        buildSession({ refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN) }),
      );
      sessions.update.mockResolvedValue({
        affected: 1,
        raw: [],
        generatedMaps: [],
      });

      const issued = await service.refresh(REFRESH_TOKEN);

      expect(issued.refreshToken).not.toBe(REFRESH_TOKEN);
      expect(issued.refreshTokenExpiresAt).toEqual(SESSION_EXPIRES_AT);
    });
  });

  describe('logout', () => {
    it('deletes the session by the current or the previous hash of the refresh token', async () => {
      deleteSessionRows.mockResolvedValue({
        raw: [{ id: SESSION_ID, user_id: USER_ID }],
      });

      await service.logout(REFRESH_TOKEN);

      expect(deleteWhere).toHaveBeenCalledWith(
        'refresh_token_hash = :refreshTokenHash OR previous_refresh_token_hash = :refreshTokenHash',
        { refreshTokenHash: refreshTokens.hash(REFRESH_TOKEN) },
      );
    });

    it('logs the logout with user and session ids when a session was deleted', async () => {
      deleteSessionRows.mockResolvedValue({
        raw: [{ id: SESSION_ID, user_id: USER_ID }],
      });

      await service.logout(REFRESH_TOKEN);

      expect(info).toHaveBeenCalledWith({
        msg: 'user logged out',
        userId: USER_ID,
        sessionId: SESSION_ID,
      });
    });

    it('resolves and logs only at debug level for an unknown refresh token', async () => {
      deleteSessionRows.mockResolvedValue({ raw: [] });

      const logout = service.logout(REFRESH_TOKEN);

      await expect(logout).resolves.toBeUndefined();
      expect(info).not.toHaveBeenCalledWith(
        expect.objectContaining({ msg: 'user logged out' }),
      );
      expect(debug).toHaveBeenCalledWith({
        msg: 'logout without a known session',
      });
    });

    it('resolves without touching the database when no refresh token was sent', async () => {
      const logout = service.logout(undefined);

      await expect(logout).resolves.toBeUndefined();
      expect(sessions.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('getCurrentUser', () => {
    it('returns the public view of the user', async () => {
      findUserBy.mockResolvedValue(buildUser());

      const user = await service.getCurrentUser(USER_ID);

      expect({
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
      }).toEqual({
        id: USER_ID,
        email: USER_EMAIL,
        createdAt: USER_CREATED_AT,
      });
    });

    it('throws InvalidAccessTokenException when the user was deleted', async () => {
      findUserBy.mockResolvedValue(null);

      const getCurrentUser = service.getCurrentUser(USER_ID);

      await expect(getCurrentUser).rejects.toBeInstanceOf(
        InvalidAccessTokenException,
      );
    });
  });
});
