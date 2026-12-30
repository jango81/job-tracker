import type { JobPosting } from '@/vacancy-extraction/interfaces/job-posting.interface.js';
import type { VacancyPage } from '@/vacancy-extraction/interfaces/vacancy-page.interface.js';

/** Visible text of the default test page: long enough to be sent, names the employer and the role. */
export const VACANCY_PAGE_TEXT =
  'Acme Oy is hiring a Backend Developer for its Helsinki office. '.repeat(4);

/**
 * Builds an untrusted page with the default test text and no `JobPosting`.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildVacancyPage(
  overrides: Partial<VacancyPage> = {},
): VacancyPage {
  return {
    title: null,
    siteName: null,
    text: VACANCY_PAGE_TEXT,
    jobPosting: null,
    ...overrides,
  };
}

/**
 * Builds a `JobPosting` with the default test values, no description and no logo link.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildJobPosting(
  overrides: Partial<JobPosting> = {},
): JobPosting {
  return {
    title: 'Backend Developer',
    companyName: 'Acme Oy',
    description: null,
    logoLink: null,
    ...overrides,
  };
}
