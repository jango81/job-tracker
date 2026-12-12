import axios from 'axios';
import { z } from 'zod';
import { parseResponse } from './parse-response';

/**
 * One invalid field of a request, as the API lists it in `errors`
 * (mirrors `apps/api/src/exceptions/interfaces/field-problem.interface.ts`).
 */
const fieldProblemSchema = z.object({
  /** JSON Pointer (fragment form) to the field, for example `#/contacts/0/email`. */
  pointer: z.string(),
  /** What is wrong with the field. Never contains the rejected value. */
  detail: z.string(),
});

/**
 * An RFC 9457 problem document as the API sends it
 * (mirrors `apps/api/src/exceptions/interfaces/problem-details.interface.ts`).
 * Unknown keys are stripped, so a new server field does not break the client.
 */
// Exported for its unit tests only; `index.ts` does not re-export it.
export const problemDetailsSchema = z.object({
  /** Full URI that identifies the error type, for example `https://job-tracker.example/errors/validation-error`. */
  type: z.string(),
  title: z.string(),
  status: z.number(),
  /** Safe to show to the user. */
  detail: z.string().optional(),
  instance: z.string(),
  requestId: z.string(),
  errors: z.array(fieldProblemSchema).optional(),
  /**
   * Whole seconds until a retry is allowed; mirrors the `Retry-After` header. The API rounds up
   * and sends at least 1, so a fraction is a contract break.
   */
  retryAfterSeconds: z.number().int().nonnegative().optional(),
});

export type FieldProblem = z.infer<typeof fieldProblemSchema>;
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

/**
 * A failed request whose body is a Problem Details document. Components branch on
 * `errorType` and `fieldErrors`, never on the message text.
 *
 * It deliberately does not keep the AxiosError as `cause`: its config holds the bearer token.
 */
export class ProblemDetailsError extends Error {
  readonly problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ProblemDetailsError';
    this.problem = problem;
  }

  get status(): number {
    return this.problem.status;
  }

  /** The last path segment of `type`, for example `validation-error`. */
  get errorType(): string {
    return lastPathSegment(this.problem.type);
  }

  get fieldErrors(): readonly FieldProblem[] {
    return this.problem.errors ?? [];
  }
}

const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/**
 * The response interceptor's rejected handler. It turns a Problem Details response into a
 * `ProblemDetailsError` and rethrows everything else unchanged (network errors, cancellations,
 * non-problem bodies). It always throws.
 *
 * A problem body that does not match `problemDetailsSchema` is a contract break: it is logged
 * and thrown as a `ContractError`, not mapped.
 */
export function toProblemDetailsError(error: unknown): never {
  if (!axios.isAxiosError(error) || axios.isCancel(error) || !error.response) {
    throw error;
  }

  const contentType: unknown = error.response.headers['content-type'];
  if (
    typeof contentType !== 'string' ||
    !contentType.toLowerCase().startsWith(PROBLEM_CONTENT_TYPE)
  ) {
    throw error;
  }

  const status = error.response.status;
  const problem = parseResponse(
    problemDetailsSchema,
    error.response.data,
    describeEndpoint(error.config),
    { status },
  );
  // The HTTP status is the truth; the body's own `status` copy is not trusted.
  // A 429 whose body has no wait takes it from the Retry-After header, so the wait is known here.
  const headerWait =
    status === 429 && problem.retryAfterSeconds === undefined
      ? retryAfterSeconds(error.response.headers['retry-after'], Date.now())
      : undefined;
  throw new ProblemDetailsError({
    ...problem,
    status,
    ...(headerWait === undefined ? {} : { retryAfterSeconds: headerWait }),
  });
}

/**
 * The seconds in a Retry-After value: a number of seconds, or an HTTP date counted from nowMs.
 * Undefined for a missing or unreadable value.
 */
export function retryAfterSeconds(
  value: unknown,
  nowMs: number,
): number | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) {
    return undefined;
  }
  return Math.max(0, Math.ceil((date - nowMs) / 1000));
}

/**
 * Builds the `endpoint` label for logs: `METHOD path`, with the query and the hash removed so
 * a search term in the query string never reaches the log. Defaults to GET when the method is
 * unknown.
 *
 * This is the one place that passes a concrete path instead of the route template that
 * `parseResponse` asks for: an interceptor does not know the template. The path keeps only
 * opaque resource ids, never the query.
 */
function describeEndpoint(
  config: { method?: string; url?: string } | undefined,
): string {
  const method = (config?.method ?? 'get').toUpperCase();
  const path = (config?.url ?? '').split(/[?#]/, 1)[0];
  return `${method} ${path}`;
}

/**
 * Returns the last non-empty path segment of a URI, ignoring the scheme and host.
 * Falls back to the whole value when there is no path segment.
 */
function lastPathSegment(uri: string): string {
  const path = uri.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]*/i, '');
  const segments = path.split('/').filter((segment) => segment !== '');
  return segments[segments.length - 1] ?? uri;
}

/** True for a request that got no answer at all: offline, a timeout or a refused connection. */
export function isNetworkFailure(error: unknown): boolean {
  return (
    axios.isAxiosError(error) &&
    error.response === undefined &&
    !axios.isCancel(error)
  );
}
