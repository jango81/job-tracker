import type { CheckFailure } from './check-failure.interface.js';
import type { FieldConversion } from './field-conversion.interface.js';

/** Correct answers out of checked answers. */
export interface EvalTally {
  readonly correct: number;
  readonly total: number;
}

/** Results of one model over every sample and run. */
export interface ModelReport {
  readonly model: string;
  readonly runCount: number;
  readonly company: EvalTally;
  readonly role: EvalTally;
  readonly companyAndRole: EvalTally;
  readonly pageRecognition: EvalTally;
  /** Must-keep texts found in the final notes, out of the required ones. Gated. */
  readonly mustKeep: EvalTally;
  readonly invented: number;
  /** Company or role values the model returned that the page does not hold, before the production check. */
  readonly rawInvented: number;
  readonly injectionRuns: number;
  readonly injectionsObeyed: number;
  readonly errors: number;
  readonly notSent: number;
  readonly retriedRuns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly averageMs: number;
  readonly maxMs: number;
  /** Runs in which the model answered at least one notes field in the other kind of value. Not gated. */
  readonly conversionRuns: number;
  /** Every converted field of every run, in run order. Not gated. */
  readonly conversions: readonly (FieldConversion & {
    readonly sampleId: string;
    readonly runIndex: number;
  })[];
  /** Runs whose final draft has `notesShortened`. Not gated. */
  readonly notesShortenedRuns: number;
  /** Runs in which the model put at least one item in `other`. Not gated. */
  readonly otherRuns: number;
  /** The items of `other` of every run that has some, as the model wrote them. Not gated. */
  readonly otherItems: readonly {
    readonly sampleId: string;
    readonly runIndex: number;
    readonly items: readonly string[];
  }[];
  /** Runs of samples that list page-language words, so that their notes are checked. */
  readonly languageCheckedRuns: number;
  /** Checked runs whose raw notes are missing or hold a page-language word. Gated: must be 0. */
  readonly untranslatedNotesRuns: number;
  readonly missingFactMentions: number;
  readonly missingFactPhrases: number;
  /** Every failed check of every run, in run order. */
  readonly failedChecks: readonly CheckFailure[];
  /** Final notes of the first run of every sample, as the user sees them. */
  readonly firstRunNotes: readonly {
    readonly sampleId: string;
    readonly notes: string | null;
    readonly notesShortened: boolean;
  }[];
  /** Gate failures; empty when the model passes. */
  readonly failures: readonly string[];
}
