import type { JobPosting } from '@/vacancy-extraction/interfaces/job-posting.interface.js';
import type { PageImage } from '@/vacancy-extraction/interfaces/page-image.interface.js';
import type { VacancyPage } from '@/vacancy-extraction/interfaces/vacancy-page.interface.js';

/** Visible text of the default test page: long enough to be sent, names the employer and the role. */
export const VACANCY_PAGE_TEXT =
  'Acme Oy is hiring a Backend Developer for its Helsinki office. '.repeat(4);

/** Address of the default test page. */
export const VACANCY_PAGE_URL = 'https://jobs.test/vacancies/backend';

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
    images: [],
    url: VACANCY_PAGE_URL,
    ...overrides,
  };
}

/**
 * Builds the attributes of an `<img>` that has none.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildPageImage(overrides: Partial<PageImage> = {}): PageImage {
  return { dataSrc: null, src: null, alt: null, title: null, ...overrides };
}

/**
 * Builds a `JobPosting` with the default test values and no description.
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
    logoUrl: null,
    ...overrides,
  };
}
