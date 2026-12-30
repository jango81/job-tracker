import type { VacancyDraft } from './vacancy-draft.interface.js';
import type { VacancyPage } from './vacancy-page.interface.js';
import type { ExtractionQuota } from '../quota/interfaces/extraction-quota.interface.js';

/** What the pipeline gives the service: the draft, the quota and the page it was read from. */
export interface VacancyPipelineOutcome {
  /** The draft; at least one of `company` and `role` is set. */
  readonly draft: VacancyDraft;

  /** The user's quota after the attempt was charged. */
  readonly quota: ExtractionQuota;

  /** The untrusted page, for the logo step. It never leaves the API. */
  readonly page: VacancyPage;
}
