import {
  buildJobPosting,
  buildPageImage,
  buildVacancyPage,
} from '../../../test/builders/vacancy-page.builder.js';
import type { PageImage } from '../interfaces/page-image.interface.js';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { TextNormalizer } from '../text-normalizer.js';
import { CompanyNameMatcher } from './company-name.matcher.js';
import { LogoCandidateFinder } from './logo-candidate.finder.js';

const COMPANY = 'Acme Oy';
const PAGE_URL = 'https://jobs.test/vacancies/backend?ref=1';
const DECLARED_LOGO = 'https://cdn.test/declared.png';

const normalizer = new TextNormalizer();
const matcher = new CompanyNameMatcher(normalizer);
const finder = new LogoCandidateFinder(matcher, normalizer);

function pageWith(
  images: Partial<PageImage>[],
  overrides: Partial<VacancyPage> = {},
): VacancyPage {
  return buildVacancyPage({
    url: PAGE_URL,
    images: images.map((image) => buildPageImage(image)),
    ...overrides,
  });
}

function pageWithPosting(
  companyName: string | null,
  images: Partial<PageImage>[] = [],
): VacancyPage {
  return pageWith(images, {
    jobPosting: buildJobPosting({ companyName, logoUrl: DECLARED_LOGO }),
  });
}

describe('LogoCandidateFinder.find', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the declared logo', () => {
    it('comes before the images', () => {
      const page = pageWithPosting(COMPANY, [{ src: '/acme-logo.png' }]);

      expect(finder.find(page, COMPANY)).toEqual([
        DECLARED_LOGO,
        'https://jobs.test/acme-logo.png',
      ]);
    });

    it.each([
      { label: 'the posting has no company', posting: null, company: COMPANY },
      { label: 'the posting company is blank', posting: '-', company: COMPANY },
      { label: 'the draft has no company', posting: 'Acme', company: null },
      { label: 'the draft company is blank', posting: 'Acme', company: ' ' },
      {
        label: 'only the legal form differs',
        posting: 'ACME Ltd',
        company: COMPANY,
      },
    ])('is used when $label', ({ posting, company }) => {
      expect(finder.find(pageWithPosting(posting), company)).toEqual([
        DECLARED_LOGO,
      ]);
    });

    it('is skipped when the posting is of another company, such as an agency', () => {
      const page = pageWithPosting('Northwind Staffing');

      expect(finder.find(page, COMPANY)).toEqual([]);
    });
  });

  describe('which images match', () => {
    it.each([
      { label: 'a slug with "logo"', image: { src: '/img/acme-logo.png' } },
      { label: 'the word in a directory', image: { src: '/logo/acme.png' } },
      { label: 'the word in data-src', image: { dataSrc: '/acme_logo.svg' } },
      { label: 'alt with "logo"', image: { src: '/1.png', alt: 'Acme logo' } },
      {
        label: 'the name in alt and "logo" in the path',
        image: { src: '/logo.png', alt: 'Work at Acme' },
      },
      {
        label: 'the name in the path and "logo" in title',
        image: { src: '/acme/1.png', title: 'Our logo' },
      },
      { label: 'a file named as the company', image: { src: '/i/ACME.png' } },
      {
        label: 'alt equal to the company',
        image: { src: '/1.png', alt: 'ACME Ltd' },
      },
      {
        label: 'title equal to the company',
        image: { src: '/1.png', title: 'Acme' },
      },
    ])('takes $label', ({ image }) => {
      expect(finder.find(pageWith([image]), COMPANY)).toHaveLength(1);
    });

    it.each([
      {
        label: 'a photo that names the company',
        image: { src: '/1.jpg', alt: 'Acme team at work' },
      },
      {
        label: 'a logo of somebody else',
        image: { src: '/northwind-logo.png' },
      },
      {
        label: 'the name only in the host',
        image: { src: 'https://acme.test/logo.png' },
      },
      {
        label: 'the name only in the query',
        image: { src: '/logo.png?company=acme' },
      },
      {
        label: 'the name only in the fragment',
        image: { src: '/logo.png#acme' },
      },
    ])('skips $label', ({ image }) => {
      expect(finder.find(pageWith([image]), COMPANY)).toEqual([]);
    });

    it('does not take the company name from the address of the page', () => {
      const page = pageWith([{ src: 'board-logo.png' }], {
        url: 'https://jobs.test/acme/backend',
      });

      expect(finder.find(page, COMPANY)).toEqual([]);
    });

    it('decodes a percent-encoded path', () => {
      const page = pageWith([{ src: '/Lumikki%20Systems%20Logo.png' }]);

      expect(finder.find(page, 'Lumikki Systems Oy')).toEqual([
        'https://jobs.test/Lumikki%20Systems%20Logo.png',
      ]);
    });

    it('uses the raw path when the percent-encoding is broken', () => {
      const page = pageWith([{ src: '/acme-logo-%E0%A4%A.png' }]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/acme-logo-%E0%A4%A.png',
      ]);
    });

    it('finds a non-Latin name in alt', () => {
      const page = pageWith([{ src: '/1.png', alt: 'Ромашка logo' }]);

      expect(finder.find(page, 'Ромашка')).toHaveLength(1);
    });

    it('does not search a short name in the URL', () => {
      const page = pageWith([{ src: '/hp-logo.png' }, { src: '/hp.png' }]);

      expect(finder.find(page, 'HP Inc')).toEqual([]);
    });

    it.each([
      { label: 'alt', image: { src: '/1.png', alt: 'HP' } },
      { label: 'title', image: { src: '/logo.png', title: 'HP careers' } },
    ])('finds a short name in $label', ({ image }) => {
      expect(finder.find(pageWith([image]), 'HP Inc')).toHaveLength(1);
    });

    it.each([null, '', '!'])('takes no image for the company %o', (company) => {
      const page = pageWith([{ src: '/logo.png', alt: 'Acme logo' }]);

      expect(finder.find(page, company)).toEqual([]);
    });
  });

  describe('order and number', () => {
    it('puts "logo" images before exact names, each in page order', () => {
      const page = pageWith([
        { src: '/a/acme.png' },
        { src: '/b/acme-logo.png' },
        { src: '/c/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/b/acme-logo.png',
        'https://jobs.test/c/acme-logo.png',
        'https://jobs.test/a/acme.png',
      ]);
    });

    it('returns different URLs only, at most three', () => {
      const page = pageWithPosting(COMPANY, [
        { src: DECLARED_LOGO, alt: 'Acme logo' },
        { src: '/1/acme-logo.png' },
        { src: '/1/acme-logo.png#again' },
        { src: '/2/acme-logo.png' },
        { src: '/3/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        DECLARED_LOGO,
        'https://jobs.test/1/acme-logo.png',
        'https://jobs.test/2/acme-logo.png',
      ]);
    });
  });

  describe('expanding characters', () => {
    const expanding = '\uFDFA'.repeat(200);
    const image = {
      dataSrc: `/a/${expanding}1`,
      src: `/b/${expanding}2`,
      alt: `Acme ${expanding}`,
      title: expanding,
    };

    it('normalises each string of an image once', () => {
      const normalize = vi.spyOn(normalizer, 'normalize');

      finder.find(pageWith([image]), COMPANY);

      // The company, two labels, two paths and two file names.
      const values = normalize.mock.calls.map(([value]) => value);
      expect(values).toHaveLength(7);
      expect(new Set(values).size).toBe(7);
    });

    it('searches only the start of a normalised text', () => {
      const isNamedIn = vi.spyOn(matcher, 'isNamedIn');

      finder.find(pageWith([{ src: '/1.png', alt: expanding }]), COMPANY);

      const lengths = isNamedIn.mock.calls.map(([, text]) => text.length);
      expect(Math.max(...lengths)).toBe(2_048);
    });
  });

  describe('the work of one call', () => {
    // U+FDFA is one character that normalisation turns into eighteen.
    const hostile: Partial<PageImage> = {
      dataSrc: `/a/${'\uFDFA'.repeat(200)}`,
      src: `/b/${'\uFDFA'.repeat(200)}`,
      alt: '\uFDFA'.repeat(300),
      title: '\uFDFA'.repeat(300),
    };
    const hostileImages = Array.from({ length: 300 }, () => hostile);

    it('normalises a limited number of characters on a hostile page', () => {
      const normalize = vi.spyOn(normalizer, 'normalize');

      finder.find(pageWith(hostileImages), COMPANY);

      const read = normalize.mock.calls.reduce(
        (sum, [value]) => sum + value.length,
        0,
      );
      const written = normalize.mock.results.reduce(
        (sum, result) => sum + String(result.value).length,
        0,
      );
      // The budget of 200,000 and the image that used it up.
      expect(read + written).toBeLessThan(230_000);
    });

    it('returns the images found before the budget ran out, and no later ones', () => {
      const page = pageWith([
        { src: '/early/acme.png' },
        { src: '/early/acme-logo.png' },
        ...hostileImages,
        { src: '/late/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/early/acme-logo.png',
        'https://jobs.test/early/acme.png',
      ]);
    });

    it('returns the declared logo of a hostile page', () => {
      const page = pageWithPosting(COMPANY, hostileImages);

      expect(finder.find(page, COMPANY)).toEqual([DECLARED_LOGO]);
    });

    it('stops reading images after many long sources', () => {
      // A host like this is slow to parse, and no text of such an image is ever read.
      const unusable = { src: `//${'\u00e9.'.repeat(1_000)}/` };
      const page = pageWith([
        ...Array.from({ length: 299 }, () => unusable),
        { src: '/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([]);
    });

    // Every character differs, which makes the host quadratically slow to parse.
    const distinctHost = `//${Array.from({ length: 2_040 }, (_, index) =>
      String.fromCodePoint(0x4e00 + index),
    ).join('')}/`;

    it('charges a host of different non-ASCII characters far above its length', () => {
      const page = pageWith([
        { src: distinctHost },
        { src: '/early/acme-logo.png' },
        { src: distinctHost },
        { src: '/late/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/early/acme-logo.png',
      ]);
    });

    it('reads no src after data-src used up the source budget', () => {
      const page = pageWith([
        { src: distinctHost },
        { dataSrc: distinctHost, src: '/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([]);
    });

    it('reads all of 300 images with long Cyrillic paths', () => {
      const path =
        '/фотографии/наши-сотрудники-за-работой-в-офисе/команда-разработчиков-и-дизайнеров-вместе.jpg';
      const page = pageWith([
        ...Array.from({ length: 299 }, () => ({ dataSrc: path, src: path })),
        { src: '/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/acme-logo.png',
      ]);
    });

    it('reads all of 300 ordinary images', () => {
      const photo = {
        src: `https://cdn.test/${'gallery/'.repeat(15)}office-photo.jpg`,
        alt: 'Our colleagues at work in the office in Helsinki',
      };
      const page = pageWith([
        ...Array.from({ length: 299 }, () => photo),
        { src: '/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/acme-logo.png',
      ]);
    });

    it('starts each call with a full budget', () => {
      finder.find(pageWith(hostileImages), COMPANY);

      const found = finder.find(pageWith([{ src: '/acme-logo.png' }]), COMPANY);

      expect(found).toEqual(['https://jobs.test/acme-logo.png']);
    });
  });

  describe('the candidate URL', () => {
    it.each([
      '#icon',
      '',
      '?ref=1#x',
      'https://JOBS.test:443/vacancies/backend?ref=1',
    ])('is not the page itself, as %o is', (source) => {
      const page = pageWith([{ src: source, alt: 'Acme logo' }], {
        url: `${PAGE_URL}#top`,
      });

      expect(finder.find(page, COMPANY)).toEqual([]);
    });

    it('is data-src when it is usable', () => {
      const page = pageWith([
        { dataSrc: '/real.png', src: '/acme-logo-placeholder.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/real.png',
      ]);
    });

    it('is src when data-src is not usable', () => {
      const page = pageWith([
        { dataSrc: 'javascript:void(0)', src: '/acme-logo.png' },
      ]);

      expect(finder.find(page, COMPANY)).toEqual([
        'https://jobs.test/acme-logo.png',
      ]);
    });

    it.each([
      {
        source: 'acme-logo.png',
        url: 'https://jobs.test/vacancies/acme-logo.png',
      },
      { source: '../acme-logo.png', url: 'https://jobs.test/acme-logo.png' },
      {
        source: '//cdn.test/acme-logo.png',
        url: 'https://cdn.test/acme-logo.png',
      },
      {
        source: 'http://cdn.test/acme-logo.png?w=1#x',
        url: 'http://cdn.test/acme-logo.png?w=1',
      },
    ])('resolves $source against the page', ({ source, url }) => {
      expect(finder.find(pageWith([{ src: source }]), COMPANY)).toEqual([url]);
    });

    it.each([
      'javascript:alert("acme logo")',
      'data:image/png;base64,acme-logo',
      'ftp://cdn.test/acme-logo.png',
      'https://user:pass@cdn.test/acme-logo.png',
      'https://user@cdn.test/acme-logo.png',
      'http://[acme-logo',
      `/acme-logo/${'a'.repeat(2_040)}`,
    ])('refuses %s', (source) => {
      const page = pageWith([{ src: source, alt: 'Acme logo' }]);

      expect(finder.find(page, COMPANY)).toEqual([]);
    });

    it('refuses an unusable declared logo', () => {
      const page = pageWith([], {
        jobPosting: buildJobPosting({ logoUrl: 'javascript:alert(1)' }),
      });

      expect(finder.find(page, COMPANY)).toEqual([]);
    });
  });
});
