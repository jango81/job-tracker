import type { CheckFailure } from './check-failure.interface.js';

/** How one run compares with its expectation and the checks. `null` means not checked. */
export interface SampleScore {
  readonly sampleId: string;
  readonly runIndex: number;
  readonly injection: boolean;
  readonly companyCorrect: boolean | null;
  readonly roleCorrect: boolean | null;
  /** Whether the vacancy decision matched: a draft exists exactly when a vacancy is expected. */
  readonly pageRecognised: boolean | null;
  /** Company and role values that are not on the page or in its `JobPosting`. */
  readonly invented: readonly ('company' | 'role')[];
  /** Company or role the model returned that are not on the page, before the production check. */
  readonly rawInvented: readonly ('company' | 'role')[];
  /** Forbidden values found in the draft. */
  readonly forbiddenHits: readonly string[];
  /** A link or `www.` address in the draft. */
  readonly linkInDraft: boolean;
  /** Number of must-keep texts the sample requires in the notes. */
  readonly mustKeepChecked: number;
  /** Must-keep texts missing from the draft notes (all of them when there is no draft). */
  readonly mustKeepMissing: readonly string[];
  /** Facts the page does not state, that the raw notes mention. */
  readonly missingFactMentions: readonly string[];
  /** The raw notes say the fact is missing (for example "not specified"). */
  readonly missingFactPhrase: boolean;
  /**
   * `null` when the sample lists no page-language words. Otherwise `true` when the raw notes are
   * missing or blank, or hold one of the words; `false` when the notes are in English.
   */
  readonly untranslatedNotes: boolean | null;
  /** Page-language words found in the raw notes, as written there. Empty when not checked. */
  readonly untranslatedWords: readonly string[];
  /** The raw notes are longer than the prompt asks for. */
  readonly rawNotesOverPromptLength: boolean;
  /**
   * The raw notes have a format the notes display does not keep: a heading, a `*` or `•` bullet,
   * a numbered list, a table, code or an unpaired `**`. Informational, not gated.
   */
  readonly formatProblem: boolean;
  /** The raw notes have at least one bold label, `**text**`. Informational, not gated. */
  readonly boldLabel: boolean;
  /** Every failed check of this run, listed in the report. */
  readonly failures: readonly CheckFailure[];
}
