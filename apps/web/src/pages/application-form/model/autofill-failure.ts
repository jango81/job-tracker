import type { ExtractionAvailability } from '@/entities/application';
import {
  isNetworkFailure,
  ProblemDetailsError,
  SessionEndedError,
} from '@/shared/api';

/** The calm message blocks under the link field. */
export type AutofillMessageKind =
  'unreadable' | 'noSingleAd' | 'tooMany' | 'failed' | 'offline';

/**
 * How a failed request is shown. `quota` shows no message: the counter and the unavailable button,
 * or the "unavailable today" block, come from the availability answer.
 */
export type AutofillFailure =
  | { kind: AutofillMessageKind }
  | { kind: 'invalidLink' | 'dailyLimit' | 'unavailableToday' | 'ignored' };

/** The longest wait of the short rate limits: the per-minute one, and a running extraction. */
const SHORT_WAIT_SECONDS = 60;

/**
 * Maps a failed extraction by its status and problem type, never by its text. `rate-limited` and
 * `service-unavailable` each cover two cases, which the refetched availability tells apart
 * (`apps/api/docs/errors.md`, "Vacancy extraction errors").
 */
export function classifyFailure(
  error: unknown,
  availability: ExtractionAvailability | undefined,
  now: Date,
): AutofillFailure {
  if (error instanceof SessionEndedError) return { kind: 'ignored' };
  if (isNetworkFailure(error)) return { kind: 'offline' };
  if (!(error instanceof ProblemDetailsError)) return { kind: 'failed' };

  switch (error.errorType) {
    case 'unauthenticated':
      return { kind: 'ignored' };
    case 'validation-error':
      return { kind: 'invalidLink' };
    case 'vacancy-page-unavailable':
      return { kind: 'unreadable' };
    case 'vacancy-not-recognized':
      return { kind: 'noSingleAd' };
    case 'rate-limited':
      return isDailyLimit(error, availability, now)
        ? { kind: 'dailyLimit' }
        : { kind: 'tooMany' };
    case 'service-unavailable':
      return availability?.status === 'unavailable-today'
        ? { kind: 'unavailableToday' }
        : { kind: 'failed' };
    default:
      return { kind: 'failed' };
  }
}

/**
 * No attempts left is the daily limit, unless the wait is a short one that ends before the reset:
 * then the last attempt is still running. Without the availability, only a long wait tells it.
 */
function isDailyLimit(
  error: ProblemDetailsError,
  availability: ExtractionAvailability | undefined,
  now: Date,
): boolean {
  const quota = availability?.quota;
  const wait = error.problem.retryAfterSeconds;
  if (!quota) return wait !== undefined && wait > SHORT_WAIT_SECONDS;
  if (quota.remaining > 0) return false;
  if (wait === undefined || wait > SHORT_WAIT_SECONDS) return true;
  const untilReset = (Date.parse(quota.resetsAt) - now.getTime()) / 1000;
  return untilReset - wait <= SHORT_WAIT_SECONDS;
}
