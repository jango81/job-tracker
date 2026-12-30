/** A company name in the form `CompanyNameMatcher` compares. Both values are normalised. */
export interface CompanyName {
  /** The name without legal forms; at least one word. */
  readonly core: string;
  /** The whole name, legal forms included. */
  readonly full: string;
}
