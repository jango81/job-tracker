import type { z } from 'zod';
import { logger } from '@/shared/lib';
import { ContractError, type ContractIssue } from './contract-error';

/**
 * Checks a response body against its zod schema before it reaches the TanStack Query cache.
 * Returns the parsed value; unknown keys are stripped by the schema, so new server fields do not
 * break the client.
 *
 * On a mismatch it logs once, at error level, with the endpoint and the issues, then throws a
 * `ContractError`. The response body is never logged: it can hold recruiter contacts and notes.
 *
 * Rules for the schemas passed here:
 * - `endpoint` is a route template written by the caller, for example `'GET /applications/:id'`.
 *   Never pass a concrete URL: it can contain ids, query strings or tokens.
 * - A custom `error` message must never interpolate `issue.input`.
 * - Do not use `reportInput`, which would put the rejected value into the issues.
 * - Do not use `z.record`, `z.strictObject`, `.strict()` or `.catchall` on objects whose keys
 *   come from user data. Zod puts those keys into `issue.path` or `issue.message`, and the
 *   issues are logged.
 *
 * `logContext` adds identifiers or status codes to the log line, for example the HTTP status.
 * It must never contain response data, and it cannot overwrite `endpoint` or `issues`.
 *
 * The `ContractError` is already logged, so global error handlers must not log it again, and it
 * must not be retried: a contract break does not heal by itself.
 */
export function parseResponse<S extends z.ZodType>(
  schema: S,
  data: unknown,
  endpoint: string,
  logContext: Readonly<Record<string, unknown>> = {},
): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const issues = toContractIssues(result.error);
  logger.error('API response does not match its contract', {
    ...logContext,
    endpoint,
    issues,
  });
  throw new ContractError(endpoint, issues);
}

/**
 * Copies only the path, code and message of each zod issue. Spreading the issue would also copy
 * `input`, which is the rejected response value.
 */
function toContractIssues(error: z.ZodError): ContractIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((segment) =>
      typeof segment === 'symbol' ? String(segment) : segment,
    ),
    code: issue.code,
    message: issue.message,
  }));
}
