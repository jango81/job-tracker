import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { JobPostingReader } from './job-posting.reader.js';
import { PageDecoder } from './page-decoder.js';
import { VacancyPageParser } from './vacancy-page-parser.js';

const HTML = 'text/html; charset=utf-8';
/** Size limit of the page loader. */
const TWO_MEGABYTES = 2 * 1024 * 1024;
/** Final address of the page, used to resolve the links of the page. */
const PAGE_URL = new URL('https://jobs.acme.test/vacancies/backend');

function readFixture(name: string): Buffer {
  return readFileSync(join(import.meta.dirname, '__fixtures__', name));
}

/** A page whose posting names an employer with the given `logo` value. */
function pageWithLogo(logo: string): string {
  const posting = {
    '@type': 'JobPosting',
    title: 'Tester',
    hiringOrganization: { name: 'Acme Oy', logo },
  };
  return `<script type="application/ld+json">${JSON.stringify(posting)}</script>`;
}

describe('VacancyPageParser.parse', () => {
  const html = new HtmlContentExtractor(new HiddenElementDetector());
  const parser = new VacancyPageParser(
    new PageDecoder(),
    html,
    new JobPostingReader(html),
  );

  function parse(source: string): VacancyPage {
    return parser.parse(Buffer.from(source), HTML, PAGE_URL);
  }

  describe('fixtures', () => {
    it('reads a page that has its vacancy only in JSON-LD', () => {
      expect(
        parser.parse(readFixture('json-ld-only.html'), HTML, PAGE_URL),
      ).toEqual({
        title: 'Backend Developer | Northwind Jobs',
        siteName: 'Northwind Jobs',
        text: '',
        jobPosting: {
          title: 'Backend Developer',
          companyName: 'Lumikki Systems Oy',
          description: 'Build APIs in TypeScript.\nPostgreSQL\nTests & reviews',
          logoLink: null,
        },
      });
    });

    it('reads a page that has its vacancy only in the text', () => {
      expect(
        parser.parse(readFixture('text-only.html'), HTML, PAGE_URL),
      ).toEqual({
        title: 'Ohjelmistokehittäjä - Kuukivi Oy',
        siteName: null,
        text: 'Ohjelmistokehittäjä\nKuukivi Oy hakee kehittäjää Tampereelle.\nNode.js\nPostgreSQL',
        jobPosting: null,
      });
    });

    it('reads a page that has only a menu', () => {
      expect(
        parser.parse(readFixture('menu-only.html'), HTML, PAGE_URL),
      ).toEqual({
        title: 'Fabrikam Careers',
        siteName: null,
        text: 'Home\nJobs\nLog in',
        jobPosting: null,
      });
    });

    it('returns a placeholder title as it is', () => {
      expect(
        parser.parse(readFixture('placeholder-title.html'), HTML, PAGE_URL),
      ).toEqual({
        title: 'page_title',
        siteName: null,
        text: 'Data Engineer\nContoso Analytics is hiring in Oulu.',
        jobPosting: null,
      });
    });
  });

  describe('title and site name', () => {
    it('returns empty values for an empty page', () => {
      expect(parse('')).toEqual({
        title: null,
        siteName: null,
        text: '',
        jobPosting: null,
      });
    });

    it('decodes entities and joins the lines of the title', () => {
      expect(parse('<title>\n R&amp;D\n Engineer </title>').title).toBe(
        'R&D Engineer',
      );
    });

    it('does not take the title of an inline icon', () => {
      expect(
        parse('<svg><title>Logo</title></svg><title>Tester</title>').title,
      ).toBe('Tester');
    });

    it('returns null for blank values', () => {
      const page = parse(
        '<title> </title><meta property="og:site_name" content=" ">',
      );

      expect(page.title).toBeNull();
      expect(page.siteName).toBeNull();
    });
  });

  describe('text', () => {
    it.each([
      {
        label: 'collapses whitespace, including non-breaking spaces',
        source: '<p>  Node.js \n\t and&nbsp;&nbsp;SQL </p>',
        text: 'Node.js and SQL',
      },
      {
        label: 'keeps inline elements on one line',
        source: '<p>Type<b>Script</b> <i>developer</i></p>',
        text: 'TypeScript developer',
      },
      {
        label: 'puts block elements and line breaks on their own lines',
        source: 'Intro<div>One<br>Two</div><div></div>Three',
        text: 'Intro\nOne\nTwo\nThree',
      },
      {
        label: 'separates table cells with a space',
        source: '<table><tr><td>Salary<td>4000<tr><td>City<td>Oulu</table>',
        text: 'Salary 4000\nCity Oulu',
      },
      {
        label: 'removes invisible formatting characters',
        source: 'Soft&shy;ware\u200B \u{E0049}\u{E0067}engineer',
        text: 'Software engineer',
      },
      {
        label: 'removes other invisible characters',
        source: 'Soft\u{FE0F}\u{E0101}ware\u115F\u3164 engineer',
        text: 'Software engineer',
      },
      {
        label: 'shows a page that is hidden until JavaScript runs',
        source:
          '<html hidden><body style="opacity:0" aria-hidden="true"><p>Visible</p><p hidden>secret',
        text: 'Visible',
      },
      {
        label: 'keeps escaped markup as text',
        source: '<p>Know &lt;b&gt; tags</p>',
        text: 'Know <b> tags',
      },
      {
        label: 'leaves out comments',
        source: 'Visible<!-- <p>secret</p> --> text',
        text: 'Visible text',
      },
      {
        label: 'drops everything nested in a hidden element',
        source: '<div hidden><p>a<br>b</p><ul><li>c</ul></div><p>Visible',
        text: 'Visible',
      },
      {
        label: 'is not fooled by a stray close tag in a hidden element',
        source: '<div hidden></span></p>secret</div>Visible',
        text: 'Visible',
      },
      {
        label: 'continues after a hidden void element',
        source: '<input hidden><img aria-hidden="true">Visible',
        text: 'Visible',
      },
    ])('$label', ({ source, text }) => {
      expect(parse(source).text).toBe(text);
    });

    it.each([
      'script',
      'style',
      'template',
      'noscript',
      'svg',
      'iframe',
      'object',
      'textarea',
      'select',
    ])('drops the content of <%s>', (name) => {
      expect(parse(`Before <${name}>secret</${name}>after`).text).toBe(
        'Before after',
      );
    });
  });

  describe('JSON-LD scripts', () => {
    it('ignores a posting inside a comment or a template', () => {
      const script =
        '<script type="application/ld+json">{"@type":"JobPosting","title":"Fake"}</script>';

      expect(
        parse(`<!--${script}--><template>${script}</template>`).jobPosting,
      ).toBeNull();
    });

    it.each(['hidden', 'aria-hidden="true"', 'style="display:none"'])(
      'reads a posting inside an element with %s, but not its text',
      (attribute) => {
        const page = parse(
          `<div ${attribute}>secret<script type="application/ld+json">{"@type":"JobPosting","title":"Tester"}</script>secret</div>Visible`,
        );

        expect(page.jobPosting?.title).toBe('Tester');
        expect(page.text).toBe('Visible');
      },
    );

    it.each(['template', 'noscript', 'iframe'])(
      'ignores a posting inside <%s>, also in a hidden element',
      (name) => {
        const page = parse(
          `<div hidden><${name}><script type="application/ld+json">{"@type":"JobPosting","title":"Fake"}</script></${name}></div>Visible`,
        );

        expect(page.jobPosting).toBeNull();
        expect(page.text).toBe('Visible');
      },
    );

    it('accepts a type with other case and parameters', () => {
      const page = parse(
        '<script type="Application/LD+JSON; charset=utf-8">{"@type":"JobPosting","title":"Tester"}</script>',
      );

      expect(page.jobPosting?.title).toBe('Tester');
    });
  });

  describe('logo', () => {
    it('resolves a relative logo against the final address of the page', () => {
      const finalUrl = new URL('https://careers.acme.test/jobs/42');

      const page = parser.parse(
        Buffer.from(pageWithLogo('img/logo.png')),
        HTML,
        finalUrl,
      );

      expect(page.jobPosting?.logoLink).toBe(
        'https://careers.acme.test/jobs/img/logo.png',
      );
    });

    it('ignores og:image, link icons and images of the page', () => {
      const posting = {
        '@type': 'JobPosting',
        title: 'Tester',
        hiringOrganization: { name: 'Acme Oy' },
      };
      const source =
        '<meta property="og:image" content="https://cdn.acme.test/og.png">' +
        '<link rel="icon" href="/favicon.ico">' +
        '<img alt="Acme Oy" src="/images/header.png">' +
        `<script type="application/ld+json">${JSON.stringify(posting)}</script>`;

      expect(parse(source).jobPosting).toEqual({
        title: 'Tester',
        companyName: 'Acme Oy',
        description: null,
        logoLink: null,
      });
    });
  });

  describe('hostile pages', () => {
    it.each([
      { label: 'elements', source: '<div>'.repeat(TWO_MEGABYTES / 5) },
      { label: 'svg elements', source: '<svg><g>'.repeat(TWO_MEGABYTES / 8) },
    ])('refuses endlessly nested $label', ({ source }) => {
      expect(() => parse(source)).toThrow(
        new PageLoadError(PageFailureReason.TOO_DEEP),
      );
    });

    it('leaves out a job description that is nested too deep and keeps the page', () => {
      const posting = {
        '@type': 'JobPosting',
        title: 'Tester',
        description: '&lt;b&gt;'.repeat(200_000),
      };
      const page = parse(
        `<script type="application/ld+json">${JSON.stringify(posting)}</script><p>Readable text`,
      );

      expect(page.text).toBe('Readable text');
      expect(page.jobPosting).toEqual({
        title: 'Tester',
        companyName: null,
        description: null,
        logoLink: null,
      });
    });

    it('accepts unusually deep but bounded nesting', () => {
      const depth = 200;

      expect(
        parse(`${'<div>'.repeat(depth)}Deep${'</div>'.repeat(depth)}`).text,
      ).toBe('Deep');
    });

    // Quadratic parsing of these takes minutes, so the default test timeout is the check.
    it.each([
      {
        label: 'close tags without a match under many open elements',
        source: `${'<b>'.repeat(250)}${'</i>'.repeat(500_000)}<p>End`,
      },
      {
        label: 'unterminated CSS comments',
        source: `<b style="${'/*'.repeat(1_000_000)}">x</b><p>End`,
      },
      {
        label: 'attributes',
        source: `<b ${Array.from({ length: 200_000 }, (_, i) => `a${i}`).join(' ')}></b><p>End`,
      },
      {
        label: 'broken JSON-LD scripts',
        source: `${'<script type="application/ld+json">{</script>'.repeat(45_000)}<p>End`,
      },
      {
        label: 'CSS escapes',
        source: `<b style="${'\\6f '.repeat(400_000)}">x</b><p>End`,
      },
      {
        label: 'raw control characters in broken JSON-LD',
        source: `<script type="application/ld+json">{"a":"${'\n'.repeat(1_000_000)}</script><p>End`,
      },
      {
        label: 'nested JSON-LD arrays',
        source: `<script type="application/ld+json">${'['.repeat(1_000_000)}${']'.repeat(1_000_000)}</script><p>End`,
      },
    ])('reads a page with a huge number of $label', ({ source }) => {
      const page = parse(source);

      expect(page.text.endsWith('End')).toBe(true);
      expect(page.jobPosting).toBeNull();
    });

    it('does not crash on an unterminated comment or tag', () => {
      expect(parse(`Text<!--${'x'.repeat(1_000_000)}`).text).toBe('Text');
      expect(parse(`Text<a ${'x '.repeat(500_000)}`).text).toBe('Text');
    });
  });
});
