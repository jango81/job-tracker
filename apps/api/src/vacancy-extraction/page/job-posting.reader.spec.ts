import type { JobPosting } from '../interfaces/job-posting.interface.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { JobPostingReader } from './job-posting.reader.js';

const POSTING = { '@type': 'JobPosting', title: 'Backend Developer' };
const EXPECTED: JobPosting = {
  title: 'Backend Developer',
  companyName: null,
  description: null,
  logoLink: null,
};
/** Final address of the page that the postings are read from. */
const PAGE_URL = new URL('https://jobs.acme.test/vacancies/backend');
const LOGO_LINK = 'https://cdn.acme.test/logo.png';

describe('JobPostingReader.read', () => {
  const reader = new JobPostingReader(
    new HtmlContentExtractor(new HiddenElementDetector()),
  );

  function read(...values: unknown[]): JobPosting | null {
    return reader.read(
      values.map((value) => JSON.stringify(value)),
      PAGE_URL,
    );
  }

  /** Reads a posting of "Acme Oy" with the given `logo` value of its organization. */
  function readWithLogo(
    logo: unknown,
    pageUrl: URL = PAGE_URL,
  ): JobPosting | null {
    const organization = { name: 'Acme Oy', logo };
    return reader.read(
      [JSON.stringify({ ...POSTING, hiringOrganization: organization })],
      pageUrl,
    );
  }

  function readDescription(description: unknown) {
    return read({ ...POSTING, description })?.description;
  }

  it.each([
    { label: 'an object', value: POSTING },
    { label: 'an array', value: [{ '@type': 'WebSite' }, POSTING] },
    { label: 'nested arrays', value: [[POSTING]] },
    { label: '@graph', value: { '@graph': [{ '@type': 'WebPage' }, POSTING] } },
    { label: 'a single @graph entity', value: { '@graph': POSTING } },
  ])('finds the posting in $label', ({ value }) => {
    expect(read(value)).toEqual(EXPECTED);
  });

  it.each([
    'http://schema.org/JobPosting',
    'https://schema.org/JobPosting',
    'schema:JobPosting',
    ['Thing', 'JobPosting'],
  ])('accepts the type %o', (type) => {
    expect(read({ ...POSTING, '@type': type })).toEqual(EXPECTED);
  });

  it.each([
    'Organization',
    'JobPostingList',
    'https://evil.test/JobPosting',
    null,
    { name: 'JobPosting' },
  ])('ignores the type %o', (type) => {
    expect(read({ ...POSTING, '@type': type })).toBeNull();
  });

  it.each([
    { label: 'one script', values: [[POSTING, POSTING]] },
    { label: 'two scripts', values: [POSTING, POSTING] },
  ])('returns null for two postings in $label', ({ values }) => {
    expect(read(...values)).toBeNull();
  });

  it('does not count postings nested in other entities', () => {
    const similar = {
      '@type': 'ItemList',
      itemListElement: [POSTING, POSTING],
    };

    expect(read(POSTING, similar)).toEqual(EXPECTED);
    expect(read(similar)).toBeNull();
  });

  it('ignores a malformed script next to a valid one', () => {
    expect(
      reader.read(
        ['{"@type": "JobPosting",', JSON.stringify(POSTING)],
        PAGE_URL,
      ),
    ).toEqual(EXPECTED);
  });

  it('reads a script with raw line breaks and tabs in its strings', () => {
    const script =
      '{"@type": "JobPosting",\r\n"title": "Backend\n\tDeveloper"}';

    expect(reader.read([script], PAGE_URL)).toEqual(EXPECTED);
  });

  it('leaves out only the field that is nested too deep', () => {
    expect(
      read({ ...POSTING, hiringOrganization: '<b>'.repeat(1000) }),
    ).toEqual(EXPECTED);
  });

  it('does not hide another error of the HTML parser', () => {
    const bug = new TypeError('bug');
    const html = new HtmlContentExtractor(new HiddenElementDetector());
    vi.spyOn(html, 'extract').mockImplementation(() => {
      throw bug;
    });

    expect(() =>
      new JobPostingReader(html).read([JSON.stringify(POSTING)], PAGE_URL),
    ).toThrow(bug);
  });

  it.each([null, 42, 'JobPosting', [], {}])(
    'returns null for the JSON value %o',
    (value) => {
      expect(read(value)).toBeNull();
    },
  );

  it('returns null for a posting without usable fields', () => {
    expect(
      read({ '@type': 'JobPosting', title: 5, hiringOrganization: {} }),
    ).toBeNull();
  });

  it('returns null when the page has too many scripts', () => {
    expect(
      reader.read(
        [JSON.stringify(POSTING), ...Array<string>(100).fill('{}')],
        PAGE_URL,
      ),
    ).toBeNull();
  });

  it.each([
    { label: 'a string', organization: 'Kuukivi Oy' },
    { label: 'an object', organization: { name: 'Kuukivi Oy' } },
    { label: 'an array', organization: [{ name: 'Kuukivi Oy' }] },
  ])('reads the company from $label', ({ organization }) => {
    expect(
      read({ ...POSTING, hiringOrganization: organization })?.companyName,
    ).toBe('Kuukivi Oy');
  });

  describe('logo', () => {
    const OTHER_LOGO_LINK = 'https://cdn.acme.test/other.png';

    it.each([
      { label: 'a string', logo: LOGO_LINK },
      {
        label: 'an ImageObject, with contentUrl before url',
        logo: {
          '@type': 'ImageObject',
          contentUrl: LOGO_LINK,
          url: OTHER_LOGO_LINK,
        },
      },
      {
        label: 'an ImageObject with only url',
        logo: { '@type': 'ImageObject', url: LOGO_LINK },
      },
      {
        label: 'the first item of a list',
        logo: [LOGO_LINK, OTHER_LOGO_LINK],
      },
    ])('reads the logo from $label', ({ logo }) => {
      expect(readWithLogo(logo)).toEqual({
        ...EXPECTED,
        companyName: 'Acme Oy',
        logoLink: LOGO_LINK,
      });
    });

    it('uses url when contentUrl is blank', () => {
      expect(readWithLogo({ contentUrl: '  ', url: LOGO_LINK })?.logoLink).toBe(
        LOGO_LINK,
      );
    });

    it.each([
      { label: 'an empty string', logo: '' },
      { label: 'a blank string', logo: ' \t ' },
      { label: 'an ImageObject with blank values', logo: { url: ' ' } },
      { label: 'an empty list', logo: [] },
    ])('treats the logo as absent for $label', ({ logo }) => {
      expect(readWithLogo(logo)?.logoLink).toBeNull();
    });

    it.each([
      {
        label: 'a relative path',
        logo: 'img/logo.png',
        expected: 'https://jobs.acme.test/vacancies/img/logo.png',
      },
      {
        label: 'a link without a scheme',
        logo: '//cdn.acme.test/logo.png',
        expected: 'https://cdn.acme.test/logo.png',
      },
    ])('resolves $label against the page address', ({ logo, expected }) => {
      expect(readWithLogo(logo)?.logoLink).toBe(expected);
    });

    it('resolves a relative link against the page address it is given', () => {
      const otherPage = new URL('https://careers.acme.test/jobs/42');

      expect(readWithLogo('img/logo.png', otherPage)?.logoLink).toBe(
        'https://careers.acme.test/jobs/img/logo.png',
      );
    });

    it.each([
      { label: 'a data URL', logo: 'data:image/png;base64,iVBORw0KGgo=' },
      { label: 'a javascript URL', logo: 'javascript:alert(1)' },
      { label: 'an ftp link', logo: 'ftp://cdn.acme.test/logo.png' },
      { label: 'a mailto link', logo: 'mailto:jobs@acme.test' },
    ])('refuses $label and keeps the posting', ({ logo }) => {
      expect(readWithLogo(logo)).toEqual({
        ...EXPECTED,
        companyName: 'Acme Oy',
        logoLink: null,
      });
    });

    it.each([
      { label: 'a string', logo: LOGO_LINK },
      {
        label: 'an ImageObject',
        logo: { '@type': 'ImageObject', url: LOGO_LINK },
      },
    ])(
      'returns null for a posting that has only $label as logo',
      ({ logo }) => {
        expect(
          read({
            '@type': 'JobPosting',
            hiringOrganization: { logo },
          }),
        ).toBeNull();
      },
    );

    it('ignores the logo of a page with no posting', () => {
      expect(
        read({
          '@type': 'Organization',
          name: 'Acme Oy',
          logo: LOGO_LINK,
        }),
      ).toBeNull();
    });
  });

  it('decodes entities in the title and the company', () => {
    expect(
      read({
        '@type': 'JobPosting',
        title: 'R&amp;D\nEngineer',
        hiringOrganization: 'Lumi &#38; Sons',
      }),
    ).toEqual({
      title: 'R&D Engineer',
      companyName: 'Lumi & Sons',
      description: null,
      logoLink: null,
    });
  });

  it.each([
    {
      label: 'HTML',
      description: '<p>Build <b>APIs</b></p><p>Test</p>',
    },
    {
      label: 'escaped HTML',
      description: '&lt;p&gt;Build &lt;b&gt;APIs&lt;/b&gt;&lt;/p&gt;Test',
    },
    {
      label: 'HTML escaped twice',
      description: '&amp;lt;p&amp;gt;Build APIs&amp;lt;/p&amp;gt;Test',
    },
    { label: 'plain text with lines', description: 'Build  APIs\r\n\r\nTest' },
  ])('turns $label in the description into text', ({ description }) => {
    expect(readDescription(description)).toBe('Build APIs\nTest');
  });

  it.each([
    {
      label: 'HTML',
      description: '<p>Real</p><p style="display:none">secret</p><!-- x -->',
    },
    {
      label: 'escaped HTML',
      description:
        '&lt;p&gt;Real&lt;/p&gt;&lt;p hidden&gt;secret&lt;/p&gt;&lt;script&gt;x&lt;/script&gt;',
    },
  ])(
    'removes hidden content from $label in the description',
    ({ description }) => {
      expect(readDescription(description)).toBe('Real');
    },
  );

  it('keeps escaped markup next to real elements as text', () => {
    expect(readDescription('<p>Know &lt;template&gt; well</p>')).toBe(
      'Know <template> well',
    );
  });

  it('returns null for a description that is not text', () => {
    expect(readDescription(['a'])).toBeNull();
  });
});
