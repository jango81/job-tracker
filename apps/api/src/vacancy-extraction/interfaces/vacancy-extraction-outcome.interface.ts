import type { VacancyDraft } from './vacancy-draft.interface.js';
import type { ExtractionQuota } from '../quota/interfaces/extraction-quota.interface.js';

/** A successful extraction: the draft and the user's quota after the charged attempt. */
export interface VacancyExtractionOutcome {
  /** The draft; at least one of `company` and `role` is set. */
  readonly draft: VacancyDraft;

  /** The user's quota after the attempt was charged. */
  readonly quota: ExtractionQuota;
}
