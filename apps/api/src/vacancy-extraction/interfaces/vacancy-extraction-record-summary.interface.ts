import type { ExtractionLogResult } from '../enums/extraction-log-result.enum.js';

/** The fields of one extraction that the log line holds. None of them is page text or a URL. */
export interface VacancyExtractionRecordSummary {
  /** Host of the link, or `null` when it cannot be read. */
  readonly host: string | null;
  /** Model name, or `null` when the model is not configured. */
  readonly model: string | null;
  readonly result: ExtractionLogResult;
  /** Whether the page declared a `JobPosting`. */
  readonly jobPostingFound: boolean;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Model calls made. */
  readonly attempts: number;
  /** Cause of a model failure (`LlmClientErrorReason` or `VacancyExtractionFailureReason`), or `null`. */
  readonly modelFailureReason: string | null;
  /** HTTP status of the provider on a model failure, or `null`. */
  readonly providerStatus: number | null;
  /** Network code of a model failure, or `null`. */
  readonly networkCode: string | null;
  /** `true` when the attempt was returned, `false` when a refund was due but not made, `null` when none was due. */
  readonly refunded: boolean | null;
  /** `true` when the draft's notes were shortened. Never the notes text. */
  readonly notesShortened: boolean;
}
