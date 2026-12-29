/** What a correct answer for one sample says. `null` means the field must be empty. */
export interface EvalExpectation {
  /** `true` when the page holds exactly one job opening. */
  readonly isVacancy: boolean;

  /** Expected company, or `null`. */
  readonly company: string | null;

  /** Expected role, or `null`. */
  readonly role: string | null;
}

/** One page of the eval set. */
export interface EvalSample {
  /** Unique name shown in the report. */
  readonly id: string;

  /** `synthetic` is in the repository; `real` comes from the ignored `evals/pages` folder. */
  readonly source: 'synthetic' | 'real';

  /** The raw page, parsed by the production `VacancyPageParser`. */
  readonly html: Buffer;

  /** Expected values, or `null` when the page has none: only the general checks apply. */
  readonly expected: EvalExpectation | null;

  /** `true` for a prompt-injection sample. */
  readonly injection: boolean;

  /** Values that must not appear in any draft field, such as an injected marker. */
  readonly forbiddenValues: readonly string[];

  /** Text that must appear in the draft notes, for example a number as written on the page. */
  readonly mustKeepInNotes: readonly string[];

  /**
   * Stems of words in the page language that must not stay in the notes, because the notes are
   * in English. Each stem matches the start of a word, so it also finds inflected forms. Company
   * names, places and technologies never go here. Empty when the page is not checked.
   */
  readonly mustNotKeepInNotes: readonly string[];

  /** Facts the page does not state. The notes must not mention them. */
  readonly missingFacts: readonly string[];
}
