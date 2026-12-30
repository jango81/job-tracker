import type { JobPosting } from '../interfaces/job-posting.interface.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { JobPostingReader } from './job-posting.reader.js';

const POSTING = { '@type': 'JobPosting', title: 'Backend Developer' };
const EXPECTED: JobPosting = {
  title: 'Backend Developer',
  companyName: null,
  description: null,
  logoUrl: null,
};

describe('JobPostingReader.read', () => {
  const reader = new JobPostingReader(
    new HtmlContentExtractor(new HiddenElementDetector()),
  );

  function read(...values: unknown[]): JobPosting | null {
    return reader.read(values.map((value) => JSON.stringify(value)));
  }

  function readDescription(description: unknown) {
    return read({ ...POSTING, description })?.description;
  }

  function readLogo(logo: unknown) {
    return read({ ...POSTING, hiringOrganization: { name: 'Acme', logo } })
      ?.logoUrl;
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
      reader.read(['{"@type": "JobPosting",', JSON.stringify(POSTING)]),
    ).toEqual(EXPECTED);
  });

  it('reads a script with raw line breaks and tabs in its strings', () => {
    const script =
      '{"@type": "JobPosting",\r\n"title": "Backend\n\tDeveloper"}';

    expect(reader.read([script])).toEqual(EXPECTED);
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
      new JobPostingReader(html).read([JSON.stringify(POSTING)]),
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
      reader.read([JSON.stringify(POSTING), ...Array<string>(100).fill('{}')]),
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
      logoUrl: null,
    });
  });

  describe('logo', () => {
    const URL_ONE = 'https://cdn.test/one.png';

    it.each([
      { label: 'a string', logo: ` ${URL_ONE} ` },
      { label: 'url of an ImageObject', logo: { url: URL_ONE } },
      { label: 'contentUrl of an ImageObject', logo: { contentUrl: URL_ONE } },
      {
        label: 'contentUrl when url is unusable',
        logo: { url: ' ', contentUrl: URL_ONE },
      },
      { label: 'the first usable item of a list', logo: [5, {}, URL_ONE] },
      { label: 'a list of objects', logo: [{ url: URL_ONE }] },
    ])('is read from $label', ({ logo }) => {
      expect(readLogo(logo)).toBe(URL_ONE);
    });

    it.each([
      { label: 'missing', logo: undefined },
      { label: 'blank', logo: '  ' },
      { label: 'a number', logo: 5 },
      { label: 'a data URL', logo: 'data:image/png;base64,AA' },
      { label: 'too long', logo: `https://cdn.test/${'a'.repeat(2_048)}` },
      { label: 'in a nested list', logo: [[URL_ONE]] },
      { label: 'far down a list', logo: [1, 2, 3, 4, 5, URL_ONE] },
    ])('is null when it is $label', ({ logo }) => {
      expect(readLogo(logo)).toBeNull();
    });

    it('comes from the organisation that gives the company name', () => {
      const organizations = [
        { name: 'Acme' },
        { name: 'Other', logo: URL_ONE },
      ];

      expect(
        read({ ...POSTING, hiringOrganization: organizations })?.logoUrl,
      ).toBeNull();
    });

    it('does not make a posting with nothing else count', () => {
      expect(
        read({ '@type': 'JobPosting', hiringOrganization: { logo: URL_ONE } }),
      ).toBeNull();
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
