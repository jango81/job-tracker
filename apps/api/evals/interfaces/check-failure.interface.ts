/** One check that a run failed, with what the model gave and what was expected. */
export interface CheckFailure {
  /** Sample the run belongs to. */
  readonly sampleId: string;

  /** Zero-based index of the run of that sample. */
  readonly runIndex: number;

  /** Checked field, for example `company` or `vacancy decision`. */
  readonly field: string;

  /** What the run produced. */
  readonly got: string;

  /** What the sample expects. */
  readonly expected: string;
}
