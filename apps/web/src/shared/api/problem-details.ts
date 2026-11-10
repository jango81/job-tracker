import axios from 'axios';

/** One invalid field of a request, as the API lists it in `errors`. */
export interface FieldProblem {
  /** JSON Pointer (fragment form) to the field, for example `#/contacts/0/email`. */
  pointer: string;
  /** What is wrong with the field. Never contains the rejected value. */
  detail: string;
}

/**
 * An RFC 9457 problem document as the API sends it
 * (mirrors `apps/api/src/exceptions/interfaces/problem-details.interface.ts`).
 * Task 13.2 replaces this hand-written type with `z.infer<typeof problemDetailsSchema>`.
 */
export interface ProblemDetails {
  /** Full URI that identifies the error type, for example `https://job-tracker.example/errors/validation-error`. */
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  requestId: string;
  errors?: FieldProblem[];
  /** Whole seconds until a retry is allowed; mirrors the `Retry-After` header. */
  retryAfterSeconds?: number;
}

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

  const body: unknown = error.response.data;
  if (!isProblemDetailsBody(body)) {
    throw error;
  }
  // The HTTP status is the truth; the body's own `status` copy is not trusted.
  throw new ProblemDetailsError({ ...body, status: error.response.status });
}

/**
 * Minimal structural check of a problem body. Task 13.2 replaces it with a zod schema.
 * It checks every field the client reads, so a body that fails it is not mapped and the
 * original AxiosError is rethrown instead.
 */
function isProblemDetailsBody(body: unknown): body is ProblemDetails {
  if (!isRecord(body)) {
    return false;
  }
  return (
    isString(body.type) &&
    isString(body.title) &&
    isString(body.instance) &&
    isString(body.requestId) &&
    typeof body.status === 'number' &&
    isOptional(body.detail, isString) &&
    isOptional(body.errors, isFieldProblemList) &&
    isOptional(body.retryAfterSeconds, isNonNegativeNumber)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNonNegativeNumber(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isFieldProblemList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        isRecord(item) && isString(item.pointer) && isString(item.detail),
    )
  );
}

/** A key that may be absent; when it is present, its value must pass `check`. */
function isOptional(
  value: unknown,
  check: (value: unknown) => boolean,
): boolean {
  return value === undefined || check(value);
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
