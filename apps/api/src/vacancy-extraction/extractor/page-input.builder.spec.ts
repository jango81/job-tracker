import {
  buildJobPosting,
  buildPageImage,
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

  it('writes the keys in a fixed order, with the posting or null', () => {
    const withPosting = buildVacancyPage({
      title: 'Careers',
      siteName: 'Jobs',
      text: 'Visible text',
      jobPosting: buildJobPosting({ description: 'Work with us' }),
    });
    const withoutPosting = buildVacancyPage({
      title: 'Careers',
      siteName: 'Jobs',
      text: 'Visible text',
      jobPosting: null,
    });

    expect(pageInput.build(withPosting, 1_000)).toBe(
      '{"title":"Careers","siteName":"Jobs","jobPosting":{"title":"Backend Developer","companyName":"Acme Oy","description":"Work with us"},"text":"Visible text"}',
    );
    expect(pageInput.build(withoutPosting, 1_000)).toBe(
      '{"title":"Careers","siteName":"Jobs","jobPosting":null,"text":"Visible text"}',
    );
  });

  it('sends nothing about images, the logo or the address of the page', () => {
    const plain = buildVacancyPage({ jobPosting: buildJobPosting() });
    const withLogo = buildVacancyPage({
      jobPosting: buildJobPosting({ logoUrl: 'https://cdn.test/logo.png' }),
      images: [buildPageImage({ src: '/logo.png', alt: 'Acme logo' })],
      url: 'https://jobs.test/ad?token=secret',
    });

    expect(pageInput.build(withLogo, 10_000)).toBe(
      pageInput.build(plain, 10_000),
    );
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

  describe('PageInputBuilder.build budget split', () => {
    const TAIL = 'THE-END-OF-THE-DESCRIPTION';

    it('keeps the tail of a long description when the visible text is empty', () => {
      const page = buildVacancyPage({
        text: '',
        jobPosting: buildJobPosting({
          description: `${'x'.repeat(9_000)}${TAIL}`,
        }),
      });

      const parsed: unknown = JSON.parse(pageInput.build(page, 20_000));

      expect(parsed).toMatchObject({
        jobPosting: {
          description: expect.stringMatching(new RegExp(`${TAIL}$`)),
        },
      });
    });

    it('gives the description its 4,000 guaranteed characters when the visible text is long', () => {
      const page = buildVacancyPage({
        text: 'a'.repeat(9_000),
        jobPosting: buildJobPosting({ description: 'd'.repeat(9_000) }),
      });

      const json = pageInput.build(page, 10_000);
      const parsed: unknown = JSON.parse(json);

      expect(json.length).toBe(10_000);
      expect(parsed).toMatchObject({
        jobPosting: { description: 'd'.repeat(4_000) },
      });
    });

    it('lets a long description use the budget a short visible text leaves', () => {
      const page = buildVacancyPage({
        text: 'Short.',
        jobPosting: buildJobPosting({ description: 'd'.repeat(9_000) }),
      });

      const json = pageInput.build(page, 10_000);
      const parsed: unknown = JSON.parse(json);

      expect(json.length).toBeLessThanOrEqual(10_000);
      expect(parsed).toMatchObject({ text: 'Short.' });
      expect(parsed).toMatchObject({
        jobPosting: { description: 'd'.repeat(9_000) },
      });
    });

    it('stays within the budget when both values are long and every character is escaped', () => {
      const page = buildVacancyPage({
        text: '"'.repeat(20_000),
        jobPosting: buildJobPosting({ description: '\\'.repeat(20_000) }),
      });

      const json = pageInput.build(page, 20_000);
      const parsed: unknown = JSON.parse(json);

      expect(json.length).toBeLessThanOrEqual(20_000);
      expect(parsed).toMatchObject({
        jobPosting: { description: expect.stringMatching(/^\\{4000,}$/) },
      });
    });

    it('never throws on lone surrogates and stays within the budget', () => {
      const page = buildVacancyPage({
        text: '\uD800'.repeat(5_000),
        jobPosting: buildJobPosting({ description: '\uDC00'.repeat(9_000) }),
      });

      const json = pageInput.build(page, 20_000);

      expect(json.length).toBeLessThanOrEqual(20_000);
      expect(() => JSON.parse(json)).not.toThrow();
    });

    it('keeps the posting title and the start of the text when the description is null and the text fills the budget', () => {
      const page = buildVacancyPage({
        title: 'Careers',
        siteName: 'Jobs',
        text: 'a'.repeat(1_000),
        jobPosting: buildJobPosting({ description: null }),
      });

      const json = pageInput.build(page, 200);
      const parsed: unknown = JSON.parse(json);

      expect(json.length).toBeLessThanOrEqual(200);
      expect(parsed).toMatchObject({
        jobPosting: { title: 'Backend Developer', description: null },
        text: expect.stringMatching(/^a+$/),
      });
    });

    it('returns an empty object when the fixed fields alone do not fit the budget', () => {
      const page = buildVacancyPage({ text: 'a'.repeat(50) });

      expect(pageInput.build(page, 10)).toBe('{}');
    });
  });
});
