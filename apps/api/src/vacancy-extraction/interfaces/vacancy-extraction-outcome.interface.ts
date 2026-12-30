import type { VacancyDraft } from './vacancy-draft.interface.js';
import type { ExtractionQuota } from '../quota/interfaces/extraction-quota.interface.js';
import type { VacancyLogo } from './vacancy-logo.interface.js';

/** A successful extraction: the draft, the user's quota after the charged attempt and the logo, if any. */
export interface VacancyExtractionOutcome {
  /** The draft; at least one of `company` and `role` is set. */
  readonly draft: VacancyDraft;

  /** The user's quota after the attempt was charged. */
  readonly quota: ExtractionQuota;

  /** The company logo waiting for the save, or `null` when there is none. Never affects the draft. */
  readonly logo: VacancyLogo | null;
}
