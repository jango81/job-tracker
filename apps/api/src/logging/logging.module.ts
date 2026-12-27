import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { Params } from 'nestjs-pino';
import { HEALTH_LIVE_PATH, HEALTH_PATH } from '@/common/constants.js';
import { Environment } from '@/common/enums/environment.enum.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { ErrorLogSerializer } from './error-log-serializer.js';

/**
 * Request paths that are polled frequently and are not access-logged. Matched exactly
 * (after the query string is removed), so a prefix such as `/api/v1/health/anything` is
 * still logged.
 */
const AUTO_LOGGING_IGNORED_PATHS = new Set([HEALTH_PATH, HEALTH_LIVE_PATH]);

/**
 * Paths removed from every log line. The serializers below already drop all headers,
 * so this is deliberate defense in depth: if a serializer is changed or a header object
 * is logged directly, credentials and cookies are still not written.
 */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-origin-secret"]',
  'res.headers["set-cookie"]',
];

/** The request fields the access log reads. */
interface LoggableRequest {
  id?: unknown;
  method?: string;
  url?: string;
}

/**
 * Strips the query string from a URL. Used for path matching (so `?x=1` cannot bypass
 * it) and for logging (query strings may carry personal data or tokens).
 *
 * @param url - Raw request URL, possibly with a query string.
 * @returns The path part only.
 */
function pathOf(url: string | undefined): string {
  return (url ?? '').split('?')[0];
}

/**
 * Serializes a request for the access log: id, method and path, nothing else.
 *
 * @param req - The request as passed to pino serializers.
 * @returns The fields written to the log.
 */
export function serializeRequest(req: LoggableRequest): {
  id: unknown;
  method: string | undefined;
  path: string;
} {
  return { id: req.id, method: req.method, path: pathOf(req.url) };
}

/**
 * Builds the nestjs-pino options from validated configuration.
 *
 * @param config - Validated configuration service.
 * @param errorSerializer - Decides what is written to the log about an error.
 * @returns Logger module parameters: structured JSON logs, pretty output only in development.
 */
export function buildLoggerParams(
  config: ConfigService<EnvironmentVariables, true>,
  errorSerializer: ErrorLogSerializer = new ErrorLogSerializer(),
): Params {
  const isDevelopment =
    config.get('NODE_ENV', { infer: true }) === Environment.DEVELOPMENT;

  return {
    pinoHttp: {
      level: config.get('LOG_LEVEL', { infer: true }),
      // The id is assigned by requestIdMiddleware, which runs before pino-http.
      genReqId: (req) => req.id,
      // Logs written while handling a request carry only `requestId`; the full
      // (serialized) request appears once, on the access log line.
      quietReqLogger: true,
      // pino-http wraps the serializer of its own error key: pino's standard serializer
      // runs first and copies message and driver fields, then ours sees only that plain
      // object and returns its `typeof`, so errors logged by pino-http itself are
      // fail-safe. Renaming the key to `httpError` also means the plain `err` key is not
      // wrapped, so `ErrorLogSerializer` receives the real Error instance for our own logs.
      customAttributeKeys: { reqId: 'requestId', err: 'httpError' },
      serializers: {
        err: (err: unknown) => errorSerializer.serialize(err),
        req: serializeRequest,
        res: (res: { statusCode: number }) => ({
          statusCode: res.statusCode,
        }),
      },
      redact: REDACTED_PATHS,
      autoLogging: {
        ignore: (req) => AUTO_LOGGING_IGNORED_PATHS.has(pathOf(req.url)),
      },
      transport: isDevelopment
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
    },
  };
}

/** Structured request and application logging through pino. */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildLoggerParams,
    }),
  ],
})
export class LoggingModule {}
