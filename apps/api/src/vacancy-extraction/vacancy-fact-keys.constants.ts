import type { VacancyFacts } from './interfaces/vacancy-facts.interface.js';

/** Keys of the fields of `VacancyFacts` that hold one text. */
type TextFactKey = {
  [K in keyof VacancyFacts]-?: VacancyFacts[K] extends string | null
    ? K
    : never;
}[keyof VacancyFacts];

/** Keys of the fields of `VacancyFacts` that hold a list of texts. */
type ListFactKey = {
  [K in keyof VacancyFacts]-?: VacancyFacts[K] extends readonly string[]
    ? K
    : never;
}[keyof VacancyFacts];

/** Text fields, in the order the notes write them. */
export const VACANCY_TEXT_FACT_KEYS = [
  'status',
  'location',
  'employment',
  'salary',
  'published',
  'deadline',
  'startDate',
] as const satisfies readonly TextFactKey[];

/** List fields, in the order the notes write them. */
export const VACANCY_LIST_FACT_KEYS = [
  'requirements',
  'tech',
  'advantages',
  'tasks',
  'offer',
  'other',
] as const satisfies readonly ListFactKey[];

/** Every key listed by the two constants above. */
type ListedFactKey =
  | (typeof VACANCY_TEXT_FACT_KEYS)[number]
  | (typeof VACANCY_LIST_FACT_KEYS)[number];

/**
 * Compile-time check that the two lists above name every key of `VacancyFacts`. A key missing
 * from them makes this constant a type error, because `true` is not assignable to `false`.
 */
export const VACANCY_FACT_KEYS_COMPLETE: [
  Exclude<keyof VacancyFacts, ListedFactKey>,
] extends [never]
  ? true
  : false = true;
