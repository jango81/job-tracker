import type {
  VacancyListFactKey,
  VacancyTextFactKey,
} from '../vacancy-fact-keys.constants.js';

/**
 * Facts about one vacancy, already cleaned of markup and control characters. Text fields are
 * `null` when the page does not say; list fields are empty when it names none. `NotesComposer`
 * turns them into the notes text. The fields and their meaning are described next to their keys
 * in `vacancy-fact-keys.constants.ts`.
 */
export interface VacancyFacts
  extends
    Readonly<Record<VacancyTextFactKey, string | null>>,
    Readonly<Record<VacancyListFactKey, readonly string[]>> {}
