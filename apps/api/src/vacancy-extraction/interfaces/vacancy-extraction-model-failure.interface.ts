/** Machine-readable cause of a failed model call. Never a message, a body or a key. */
export interface VacancyExtractionModelFailure {
  /** `LlmClientErrorReason` of the failed call, or `VacancyExtractionFailureReason` when there was no call error. */
  readonly reason: string;

  /** HTTP status the provider answered with, or `null` when it did not answer with one. */
  readonly status: number | null;

  /** Machine code of a network failure, for example `ECONNREFUSED`, or `null`. */
  readonly networkCode: string | null;
}
