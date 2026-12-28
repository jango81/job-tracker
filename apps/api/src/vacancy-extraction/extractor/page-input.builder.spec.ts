import {
  buildJobPosting,
  buildVacancyPage,
} from '../../../test/builders/vacancy-page.builder.js';
import { PageInputBuilder } from './page-input.builder.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/**
 * An escaped surrogate in JSON text. `JSON.stringify` writes a valid surrogate pair as the
 * two characters themselves and escapes a lone surrogate, so an escape here means a split pair.
 */
const ESCAPED_SURROGATE = /\\u[dD][89abAB][0-9a-fA-F]{2}/;

/** Builds the page input builder with real helpers. */
function buildPageInput(): PageInputBuilder {
  return new PageInputBuilder(new TextLimiter(), new TextSanitizer());
}

describe('PageInputBuilder.build', () => {
  const pageInput = buildPageInput();

  it('serializes every field of the page as a JSON object', () => {
    const page = buildVacancyPage({
      title: 'Careers',
      siteName: 'Jobs',
      text: 'Visible text',
      jobPosting: buildJobPosting({ description: 'Work with us' }),
    });

    const parsed: unknown = JSON.parse(pageInput.build(page, 1_000));

    expect(parsed).toEqual({
      title: 'Careers',
      siteName: 'Jobs',
      text: 'Visible text',
      jobPosting: {
        title: 'Backend Developer',
        companyName: 'Acme Oy',
        description: 'Work with us',
      },
    });
  });

  it('keeps the visible text whole when the budget allows it', () => {
    const page = buildVacancyPage({ text: 'a'.repeat(500) });

    const parsed: unknown = JSON.parse(pageInput.build(page, 1_000));

    expect(parsed).toMatchObject({ text: 'a'.repeat(500) });
  });

  it('cuts the visible text so that the JSON fits the budget, even when escaping grows it', () => {
    const page = buildVacancyPage({ text: '"'.repeat(500) });

    const json = pageInput.build(page, 300);

    expect(json.length).toBeLessThanOrEqual(300);
  });

  it.each([100, 101, 110, 121])(
    'does not split a surrogate pair when the visible text is cut to %i characters',
    (maxLength) => {
      const page = buildVacancyPage({
        text: `${'a'.repeat(60)}${'😀'.repeat(40)}`,
      });

      const json = pageInput.build(page, maxLength);

      expect(json).not.toMatch(ESCAPED_SURROGATE);
    },
  );

  it('removes control and bidi characters from the fields and the text', () => {
    const page = buildVacancyPage({
      title: 'Acme\u0007\u202E Careers',
      text: 'Hire\u0000 now\u2066',
    });

    const parsed: unknown = JSON.parse(pageInput.build(page, 1_000));

    expect(parsed).toMatchObject({
      title: 'Acme  Careers',
      text: 'Hire  now',
    });
  });

  it('keeps line breaks in the visible text', () => {
    const page = buildVacancyPage({ text: 'First line\nSecond line' });

    const parsed: unknown = JSON.parse(pageInput.build(page, 1_000));

    expect(parsed).toMatchObject({ text: 'First line\nSecond line' });
  });
});
