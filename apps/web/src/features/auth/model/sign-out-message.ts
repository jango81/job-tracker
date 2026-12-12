import { isNetworkFailure, ProblemDetailsError } from '@/shared/api';

/** The toast text for a failed sign-out, chosen by the kind of failure. */
export function signOutFailureMessage(error: unknown): string {
  if (isNetworkFailure(error)) {
    return 'Could not sign out. Check your connection and try again.';
  }
  if (
    error instanceof ProblemDetailsError &&
    error.errorType === 'rate-limited'
  ) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  return 'Could not sign out. Try again.';
}
