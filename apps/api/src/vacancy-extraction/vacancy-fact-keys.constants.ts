/** Keys of the fields of `VacancyFacts` that hold one text, in the order the notes write them. */
export const VACANCY_TEXT_FACT_KEYS = [
  /** Only that the job is closed, filled or expired. */
  'status',

  /** Place and work mode, remote work included. */
  'location',

  /** Type of employment, contract length or shifts. */
  'employment',

  /** Pay, exactly as on the page. */
  'salary',

  /** Publish date, exactly as on the page. */
  'published',

  /** Last day to apply, exactly as on the page. */
  'deadline',

  /** Start of the job, also "flexible". */
  'startDate',
] as const;

/** Keys of the fields of `VacancyFacts` that hold a list of texts, in the order the notes write them. */
export const VACANCY_LIST_FACT_KEYS = [
  /** Required skills and experience. */
  'requirements',

  /** Technologies the page names. */
  'tech',

  /** What the page calls a plus or a nice to have. */
  'advantages',

  /** What the person will do. */
  'tasks',

  /** What the employer gives; not pay, the start date or how the team works. */
  'offer',

  /** Another useful fact that fits no field above. */
  'other',
] as const;

/** Key of a field of `VacancyFacts` that holds one text. */
export type VacancyTextFactKey = (typeof VACANCY_TEXT_FACT_KEYS)[number];

/** Key of a field of `VacancyFacts` that holds a list of texts. */
export type VacancyListFactKey = (typeof VACANCY_LIST_FACT_KEYS)[number];
