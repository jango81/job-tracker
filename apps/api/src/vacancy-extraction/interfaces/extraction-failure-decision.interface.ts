import type { ExtractionLogResult } from '../enums/extraction-log-result.enum.js';

/** What a failed extraction means for the log and the attempt. */
export interface ExtractionFailureDecision {
  /** The result to log. */
  readonly result: ExtractionLogResult;

  /** Whether a charged attempt must be returned to the user. */
  readonly refund: boolean;

  /** The error to throw to the caller, already mapped to a domain exception when needed. */
  readonly error: unknown;
}
