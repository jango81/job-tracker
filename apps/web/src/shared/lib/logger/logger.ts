export interface Logger {
  warn(message: string, context: Readonly<Record<string, unknown>>): void;
  error(message: string, context: Readonly<Record<string, unknown>>): void;
}

/**
 * Console-only logger for now. Callers pass a constant message and identifiers
 * or issue summaries as `context`; never pass response bodies, tokens or
 * recruiter contact data. Logging never throws, so a failing console cannot
 * break the feature that logs.
 */
export const logger: Logger = {
  warn(message, context) {
    try {
      console.warn(message, context);
    } catch {
      // A broken console must not change the behavior of the caller.
    }
  },
  error(message, context) {
    try {
      console.error(message, context);
    } catch {
      // A broken console must not change the behavior of the caller.
    }
  },
};
