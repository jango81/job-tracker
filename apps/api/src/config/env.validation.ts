import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { LOG_LEVELS, NODE_ENVIRONMENTS } from '../common/constants.js';
import type { LogLevel, NodeEnvironment } from '../common/types.js';

/** A CORS origin: scheme and host (optional port), no path and no wildcard. */
const CORS_ORIGIN_PATTERN = /^https?:\/\/[^/\s]+$/;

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
 * Environment variables of the API, validated once at startup.
 * The app refuses to boot when any of them is missing or invalid.
 */
export class EnvironmentVariables {
  /**
   * Runtime environment. Required, with no default, so a deployment never runs
   * with development behavior (such as pretty logs) by accident.
   */
  @IsIn(NODE_ENVIRONMENTS)
  NODE_ENV: NodeEnvironment;

  /** TCP port the HTTP server listens on. */
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** Minimum pino log level. */
  @IsIn(LOG_LEVELS)
  LOG_LEVEL: LogLevel = 'info';

  /** PostgreSQL connection string, for example `postgres://user:pass@host:5432/db`. */
  @IsUrl({
    protocols: ['postgres', 'postgresql'],
    require_protocol: true,
    require_tld: false,
  })
  DATABASE_URL: string;

  /** Redis connection string, for example `redis://host:6379` or `rediss://...` for TLS. */
  @IsUrl({
    protocols: ['redis', 'rediss'],
    require_protocol: true,
    require_tld: false,
  })
  REDIS_URL: string;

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
   * Each entry is a scheme and host without a path; `*` is not allowed.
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
  CORS_ORIGIN: string[];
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
 * Validates and converts raw environment variables.
 *
 * Used as the `validate` hook of `ConfigModule` and by the TypeORM CLI data source.
 * Error messages name the failing variables and rules but never include their values,
 * so secrets cannot leak into logs.
 *
 * @param raw - Raw key/value pairs, usually `process.env` merged with `.env`.
 * @returns The typed, validated configuration with defaults applied.
 * @throws Error listing every invalid variable.
 */
export function validateEnv(
  raw: Record<string, unknown>,
): EnvironmentVariables {
  const config = plainToInstance(EnvironmentVariables, raw, {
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
