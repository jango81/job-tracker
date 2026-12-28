/**
 * The page text that a company or role must appear in, normalised once per extraction. Only
 * the parts the model could see are kept, so the check stays linear for hostile pages.
 */
export interface PageEvidence {
  /** Normalised page title, cut to its cap. */
  readonly title: string;

  /** Normalised visible text, cut to `groundingTextLength` characters before normalising. */
  readonly text: string;
}
