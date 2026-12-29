/**
 * Facts about one vacancy, already cleaned of markup and control characters. Text fields are
 * `null` when the page does not say; list fields are empty when it names none. `NotesComposer`
 * turns them into the notes text.
 */
export interface VacancyFacts {
  /** Only that the job is closed, filled or expired. */
  readonly status: string | null;

  /** Place and work mode, remote work included. */
  readonly location: string | null;

  /** Type of employment, contract length or shifts. */
  readonly employment: string | null;

  /** Pay, exactly as on the page. */
  readonly salary: string | null;

  /** Publish date, exactly as on the page. */
  readonly published: string | null;

  /** Last day to apply, exactly as on the page. */
  readonly deadline: string | null;

  /** Start of the job, also "flexible". */
  readonly startDate: string | null;

  /** Required skills and experience. */
  readonly requirements: readonly string[];

  /** Technologies the page names. */
  readonly tech: readonly string[];

  /** What the page calls a plus or a nice to have. */
  readonly advantages: readonly string[];

  /** What the person will do. */
  readonly tasks: readonly string[];

  /** What the employer gives; not pay, the start date or how the team works. */
  readonly offer: readonly string[];

  /** Another useful fact that fits no field above. */
  readonly other: readonly string[];
}
