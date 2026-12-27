import 'reflect-metadata';
import { applyDecorators } from '@nestjs/common';
import {
  plainToInstance,
  Transform,
  type ClassConstructor,
} from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  Validate,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { LOG_LEVELS } from '@/common/constants.js';
import { Environment } from '@/common/enums/environment.enum.js';
import type { LogLevel } from '@/common/types.js';
import { OriginSecretRequiredValidator } from './validators/origin-secret-required.validator.js';
import { ProductionHttpsOriginsValidator } from './validators/production-https-origins.validator.js';

/** A CORS origin: scheme and host (optional port), no path and no wildcard. */
const CORS_ORIGIN_PATTERN = /^https?:\/\/[^/\s]+$/;

/** Contains at least one non-whitespace character. */
const NON_BLANK_PATTERN = /\S/;

/** Minimum length of infrastructure passwords (PostgreSQL, Redis). */
const MIN_INFRASTRUCTURE_PASSWORD_LENGTH = 16;

/** Minimum length of the origin secret shared with the trusted proxy. */
const MIN_ORIGIN_SECRET_LENGTH = 32;

/** A value without any whitespace. HTTP trims header values, so a secret with spaces can never match. */
const NO_WHITESPACE_PATTERN = /^\S+$/;

/**
 * Validates a required string that must not be empty or whitespace-only.
 * The message names the variable but never its value.
 */
function IsNonBlankString(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    Matches(NON_BLANK_PATTERN, {
      message: '$property must not be empty or blank',
    }),
  );
}

/**
 * Converts a raw boolean flag. Only the exact strings `true` and `false` are accepted,
 * and a missing value means `false`. Other values are returned unchanged so that
 * `IsBoolean` rejects them. Converting from the raw value avoids
 * `enableImplicitConversion`, which would turn the string `false` into `true`.
 */
function parseBooleanFlag(value: unknown): unknown {
  if (value === undefined || value === 'false') {
    return false;
  }
  if (value === 'true') {
    return true;
  }
  return value;
}

/**
 * Declares a boolean flag variable: parsed from the raw value (see `parseBooleanFlag`)
 * and validated as a boolean. Its message names the variable but never its value.
 */
function BooleanFlag(): PropertyDecorator {
  return applyDecorators(
    Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
      parseBooleanFlag(obj[key]),
    ),
    IsBoolean(),
  );
}

/**
 * Splits a comma-separated list into trimmed, non-empty entries.
 * Non-string values are returned unchanged so validation reports them.
 */
function toTrimmedList(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * PostgreSQL variables. The app and the migration CLI both need them. The CLI validates
 * only these (see `validateDatabaseEnv`), so it never requires JWT or Redis secrets.
 */
export class DatabaseEnvironmentVariables {
  /** Hostname or IP address of the PostgreSQL server. */
  @IsNonBlankString()
  POSTGRES_HOST: string;

  /** TCP port of the PostgreSQL server. */
  @IsInt()
  @Min(1)
  @Max(65535)
  POSTGRES_PORT: number = 5432;

  /** PostgreSQL user name. */
  @IsNonBlankString()
  POSTGRES_USER: string;

  /** PostgreSQL user password. At least 16 characters. Never logged. */
  @IsNonBlankString()
  @MinLength(MIN_INFRASTRUCTURE_PASSWORD_LENGTH)
  POSTGRES_PASSWORD: string;

  /** Name of the PostgreSQL database. */
  @IsNonBlankString()
  POSTGRES_DB: string;

  /**
   * Whether the PostgreSQL connection uses TLS with certificate verification
   * (`rejectUnauthorized: true`). Required for managed hosts such as Neon. Accepts only
   * `true` or `false`; missing means `false`. Local compose and CI use plain connections.
   */
  @BooleanFlag()
  POSTGRES_TLS: boolean = false;
}

/**
 * Environment variables of the API, validated once at startup.
 * The app refuses to boot when any of them is missing or invalid. It includes the
 * database variables, which the migration CLI validates on its own.
 */
export class EnvironmentVariables extends DatabaseEnvironmentVariables {
  /**
   * Runtime environment. Required, with no default, so a deployment never runs
   * with development behavior (such as pretty logs) by accident.
   */
  @IsEnum(Environment)
  NODE_ENV: Environment;

  /** TCP port the HTTP server listens on. */
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** Minimum pino log level. */
  @IsIn(LOG_LEVELS)
  LOG_LEVEL: LogLevel = 'info';

  /** Hostname or IP address of the Redis server. */
  @IsNonBlankString()
  REDIS_HOST: string;

  /** TCP port of the Redis server. */
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT: number = 6379;

  /** Redis password. Required, at least 16 characters, never logged. */
  @IsNonBlankString()
  @MinLength(MIN_INFRASTRUCTURE_PASSWORD_LENGTH)
  REDIS_PASSWORD: string;

  /**
   * Whether the Redis connection uses TLS. The server certificate is always verified
   * (`rejectUnauthorized: true`) and SNI is sent from the host name. Required for managed
   * hosts such as Upstash. Accepts only `true` or `false`; missing means `false`. Local
   * compose and CI use plain connections.
   */
  @BooleanFlag()
  REDIS_TLS: boolean = false;

  /**
   * Redis logical database index (0-15). Lets several environments, such as
   * development and e2e tests, share one Redis server without mixing keys.
   */
  @IsInt()
  @Min(0)
  @Max(15)
  REDIS_DB: number = 0;

  /** Secret used to sign JWT access tokens. At least 32 characters. */
  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET: string;

  /** Lifetime of an access token in seconds (1 minute to 1 hour). */
  @IsInt()
  @Min(60)
  @Max(3600)
  JWT_ACCESS_TTL_SECONDS: number = 900;

  /** Lifetime of a refresh token in seconds (1 hour to 90 days). */
  @IsInt()
  @Min(3600)
  @Max(7_776_000)
  REFRESH_TOKEN_TTL_SECONDS: number = 2_592_000;

  /**
   * Allowed browser origins for CORS. Read from a comma-separated string,
   * for example `http://localhost:5173,https://app.example.com`.
   * Each entry is a scheme and host without a path; `*` is not allowed. In production
   * every entry must use `https://`, except loopback origins (`http://localhost` or
   * `http://127.0.0.1`, any port).
   */
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    toTrimmedList(obj['CORS_ORIGIN']),
  )
  @IsArray()
  @ArrayNotEmpty()
  @Matches(CORS_ORIGIN_PATTERN, {
    each: true,
    message:
      'each value in CORS_ORIGIN must be an origin like https://host[:port] without a path',
  })
  @Validate(ProductionHttpsOriginsValidator)
  CORS_ORIGIN: string[];

  /**
   * Base URI of the `type` member of error responses (`${base}/validation-error`).
   * It does not have to resolve, but must stay stable. Trailing slashes are removed.
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\/+$/, '') : value,
  )
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
    disallow_auth: true,
    allow_query_components: false,
    allow_fragments: false,
  })
  ERROR_TYPE_BASE_URL: string = 'https://job-tracker.example/errors';

  /**
   * Secret that the trusted proxy (Vercel) sends as the `X-Origin-Secret` header with every
   * proxied request. When set, the API rejects requests without the matching header, and
   * trusts the leftmost `X-Forwarded-For` entry as the client IP. Missing or blank means
   * off: the API then serves direct requests and ignores `X-Forwarded-For`. At least 32
   * characters when set, and no whitespace: HTTP trims header values, so such a secret could
   * never match.
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  )
  @IsOptional()
  @IsString()
  @MinLength(MIN_ORIGIN_SECRET_LENGTH)
  @Matches(NO_WHITESPACE_PATTERN, {
    message: '$property must not contain whitespace',
  })
  ORIGIN_SECRET?: string;

  /**
   * Makes `ORIGIN_SECRET` mandatory: startup fails when it is missing or blank. Hosting sets
   * it to `true`, so a lost secret cannot silently disable the origin check. Compose, CI and
   * local runs keep the default `false`.
   */
  @BooleanFlag()
  @Validate(OriginSecretRequiredValidator)
  REQUIRE_ORIGIN_SECRET: boolean = false;
}

/** Flattens nested validation errors into `PROPERTY: message, message` lines. */
function describeErrors(errors: ValidationError[]): string[] {
  return errors.flatMap((error) => {
    const messages = Object.values(error.constraints ?? {});
    const own =
      messages.length > 0 ? [`${error.property}: ${messages.join(', ')}`] : [];
    return [...own, ...describeErrors(error.children ?? [])];
  });
}

/**
 * Converts raw values into `target` and validates them. Shared by every validation entry
 * point, so they convert and report errors the same way.
 *
 * @param target - The class that declares the variables and their rules.
 * @param raw - Raw key/value pairs. Keys the class does not declare are ignored.
 * @returns The typed, validated configuration with defaults applied.
 * @throws Error listing every invalid variable.
 */
function convertAndValidate<T extends object>(
  target: ClassConstructor<T>,
  raw: Record<string, unknown>,
): T {
  const config = plainToInstance(target, raw, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(config, {
    skipMissingProperties: false,
    validationError: { target: false, value: false },
  });

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment variables:\n${describeErrors(errors).join('\n')}`,
    );
  }
  return config;
}

/**
 * Validates and converts raw environment variables.
 *
 * Used as the `validate` hook of `ConfigModule`. Error messages name the failing variables
 * and rules but never include their values, so secrets cannot leak into logs.
 *
 * @param raw - Raw key/value pairs, usually `process.env` merged with `.env`.
 * @returns The typed, validated configuration with defaults applied.
 * @throws Error listing every invalid variable.
 */
export function validateEnv(
  raw: Record<string, unknown>,
): EnvironmentVariables {
  return convertAndValidate(EnvironmentVariables, raw);
}

/**
 * Validates and converts only the database variables, for the TypeORM CLI data source.
 * Other variables in `raw` (such as a full `process.env`) are ignored, so the CLI needs
 * no JWT or Redis configuration.
 *
 * @param raw - Raw key/value pairs, usually `process.env` merged with `.env`.
 * @returns The typed, validated database configuration with defaults applied.
 * @throws Error listing every invalid database variable.
 */
export function validateDatabaseEnv(
  raw: Record<string, unknown>,
): DatabaseEnvironmentVariables {
  return convertAndValidate(DatabaseEnvironmentVariables, raw);
}
