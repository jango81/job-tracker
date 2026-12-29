import type { CheckFailure } from './check-failure.interface.js';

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
  /** Must-keep texts found in the notes, out of the required ones. */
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
  readonly rawNotesOverPromptLength: number;
  /** Runs whose raw notes are neither `null` nor blank. The base of the format and bold counts. */
  readonly runsWithNotes: number;
  /** Runs whose raw notes have a format problem (see `SampleScore.formatProblem`). Not gated. */
  readonly formatProblemRuns: number;
  /** Runs whose raw notes have at least one bold label. Not gated. */
  readonly boldLabelRuns: number;
  /** Runs of samples that list page-language words, so that their notes are checked. */
  readonly languageCheckedRuns: number;
  /** Checked runs whose notes are missing or hold a page-language word. Gated: must be 0. */
  readonly untranslatedNotesRuns: number;
  readonly missingFactMentions: number;
  readonly missingFactPhrases: number;
  /** Every failed check of every run, in run order. */
  readonly failedChecks: readonly CheckFailure[];
  /** Raw notes of the first run of every sample, for a manual look. */
  readonly firstRunNotes: readonly {
    readonly sampleId: string;
    readonly notes: string | null;
  }[];
  /** Gate failures; empty when the model passes. */
  readonly failures: readonly string[];
}
