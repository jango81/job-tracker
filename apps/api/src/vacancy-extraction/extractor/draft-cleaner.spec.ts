import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';
import { DraftCleaner } from './draft-cleaner.js';

/** Builds the cleaner with real helpers. */
function buildCleaner(): DraftCleaner {
  return new DraftCleaner(new TextLimiter(), new TextSanitizer());
}

/** Longest company name the tests check against. */
const LINE_LIMIT = 200;

describe('DraftCleaner', () => {
  const cleaner = buildCleaner();

  describe('DraftCleaner.cleanLine', () => {
    it('returns null for a null value', () => {
      expect(cleaner.cleanLine(null, LINE_LIMIT)).toBeNull();
    });

    it('removes HTML tags and keeps the words around them apart', () => {
      expect(cleaner.cleanLine('<b>Acme</b>Oy', LINE_LIMIT)).toBe('Acme Oy');
    });

    it('turns line breaks and tabs into single spaces', () => {
      expect(cleaner.cleanLine('Acme\n\tOy  ', LINE_LIMIT)).toBe('Acme Oy');
    });

    it('removes bidi formatting characters', () => {
      expect(cleaner.cleanLine('Acme\u202EOy', LINE_LIMIT)).toBe('AcmeOy');
    });

    it('returns null when nothing is left after cleaning', () => {
      expect(cleaner.cleanLine('<br>  \n ', LINE_LIMIT)).toBeNull();
    });

    it('keeps a value of exactly the limit', () => {
      const value = 'a'.repeat(LINE_LIMIT);

      expect(cleaner.cleanLine(value, LINE_LIMIT)).toBe(value);
    });

    it('returns null for a value over the limit instead of cutting it', () => {
      expect(
        cleaner.cleanLine('a'.repeat(LINE_LIMIT + 1), LINE_LIMIT),
      ).toBeNull();
    });
  });

  describe('DraftCleaner.cleanNotes', () => {
    it('returns null for a null value', () => {
      expect(cleaner.cleanNotes(null)).toBeNull();
    });

    it('keeps line breaks and collapses repeated spaces and blank lines', () => {
      expect(cleaner.cleanNotes('First  line \r\n\r\n\r\n\r\nSecond')).toBe(
        'First line\n\nSecond',
      );
    });

    it('keeps the text of markdown links and removes bare links', () => {
      expect(
        cleaner.cleanNotes(
          'See [the team](https://example.test/team) at www.example.test',
        ),
      ).toBe('See the team at');
    });

    it('returns null when only links are left', () => {
      expect(cleaner.cleanNotes('https://a.example/x')).toBeNull();
    });

    it('cuts long notes at a word boundary at 1500 characters', () => {
      expect(cleaner.cleanNotes('alpha '.repeat(300))).toBe(
        'alpha '.repeat(249) + 'alpha',
      );
    });

    it('keeps the text of a long run of unclosed tags and drops their opening brackets', () => {
      // Changed from '<a'.repeat(750): a `<` that could open a tag is dropped now.
      expect(cleaner.cleanNotes('<a'.repeat(50_000))).toBe(
        'a '.repeat(749) + 'a',
      );
    });
  });
  describe('DraftCleaner markup and link rules', () => {
    it('removes a tag that is only exposed after another tag is removed', () => {
      expect(cleaner.cleanNotes('<img<b> src=x onerror=alert(1)>')).toBeNull();
    });

    it('does not let a markdown link rebuild a tag around an image handler', () => {
      expect(
        cleaner.cleanNotes('<[img](x) src=x onerror=alert(1)>'),
      ).toBeNull();
    });

    it('does not let a markdown link rebuild a script tag', () => {
      expect(cleaner.cleanNotes('<[script](x)>')).toBeNull();
    });

    it('drops a stray bracket that could open a tag', () => {
      expect(cleaner.cleanNotes('Remote <script src=x')).toBe(
        'Remote script src=x',
      );
    });

    it('keeps plain comparisons readable', () => {
      expect(cleaner.cleanNotes('Less than < 5 years, 3 > 2')).toBe(
        'Less than < 5 years, 3 > 2',
      );
    });

    it('keeps ordinary technical text unchanged', () => {
      const text = 'Stack: Node.js, 24/7, C++, m/w/d, Salary: 4.027 EUR';

      expect(cleaner.cleanNotes(text)).toBe(text);
    });

    it.each([
      ['javascript:', 'Apply javascript:alert(1) now'],
      ['data:', 'See data:text/html,hello here'],
      ['mailto:', 'Write mailto:jobs@acme.example today'],
      ['hxxps:', 'Visit hxxps://acme.example now'],
      ['ftp:', 'Files at ftp://acme.example/x now'],
      ['protocol-relative', 'Go to //evil.example/apply now'],
    ])('removes a %s link from the notes', (_case, text) => {
      expect(cleaner.cleanNotes(text)).not.toMatch(
        /javascript|data:|mailto|hxxps|ftp|evil|acme\.example/i,
      );
    });

    it('removes a link written with full-width characters', () => {
      expect(cleaner.cleanNotes('Apply ｈｔｔｐｓ：／／evil.example now')).toBe(
        'Apply now',
      );
    });

    it('removes a link split by zero-width characters', () => {
      expect(cleaner.cleanNotes('Apply ht\u200Btp://evil.example now')).toBe(
        'Apply now',
      );
    });

    it.each([
      ['Big data: Spark, Kafka'],
      ['Metadata: yes'],
      ['Tel: 040 123'],
      ['Profile: senior'],
      ['Stack/data: SQL'],
    ])('keeps the plain text %s unchanged', (text) => {
      expect(cleaner.cleanNotes(text)).toBe(text);
    });

    // Changed from expecting 'Call today': `tel:` is no longer a link, so the number stays readable.
    it('keeps a phone number written after tel: readable', () => {
      expect(cleaner.cleanNotes('Call tel:+358401234 today')).toBe(
        'Call tel:+358401234 today',
      );
    });

    it('removes a scheme link that starts a word after a comma', () => {
      expect(cleaner.cleanNotes('Apply,https://acme.example now')).toBe(
        'Apply, now',
      );
    });

    it('rejects a one-line value far above its limit without scanning it', () => {
      expect(cleaner.cleanLine('<!--'.repeat(100_000), 200)).toBeNull();
    });

    it('removes a comment from a one-line value', () => {
      expect(cleaner.cleanLine('<!-- note --> Acme Oy', 200)).toBe('Acme Oy');
    });

    it('leaves no opening bracket of an unclosed comment in a one-line value', () => {
      expect(cleaner.cleanLine('Acme <!-- oops', 200)).not.toContain('<');
    });
  });

  describe('DraftCleaner stored characters and narrow schemes', () => {
    it.each([
      ['SMS:lla kuvauksessa'],
      ['Data:n hallinta'],
      ['Tel:040 123'],
      ['data:Python,SQL'],
      ['Big data:Spark'],
      ['hxxp is text here'],
    ])('keeps the text %s unchanged', (text) => {
      expect(cleaner.cleanNotes(text)).toBe(text);
    });

    it('keeps a mailto: without an address as text', () => {
      expect(cleaner.cleanNotes('Write mailto: us now')).toBe(
        'Write mailto: us now',
      );
    });

    it('removes a bare hxxp: link', () => {
      expect(cleaner.cleanNotes('See hxxp:acme now')).toBe('See now');
    });

    it('removes a data: link that carries a MIME type', () => {
      expect(cleaner.cleanNotes('See data:text/html,hello here')).toBe(
        'See here',
      );
    });

    it('keeps superscripts, fractions and trademark signs as the page writes them', () => {
      const text = '10³ years, 1½ years, m², Acme™ Oy';

      expect(cleaner.cleanNotes(text)).toBe(text);
    });

    it('keeps a trademark sign in a one-line value', () => {
      expect(cleaner.cleanLine('Acme™ Oy', 200)).toBe('Acme™ Oy');
    });

    it('folds full-width ASCII letters and digits to ASCII', () => {
      expect(cleaner.cleanNotes('ＡＢＣ １２３')).toBe('ABC 123');
    });

    it('folds the ideographic space to a plain space', () => {
      expect(cleaner.cleanNotes('Acme\u3000Oy now')).toBe('Acme Oy now');
    });

    it('removes a link in round brackets and the emptied brackets with it', () => {
      expect(cleaner.cleanNotes('Contact (https://a.fi/x) now')).toBe(
        'Contact now',
      );
    });

    it('removes a link in square brackets and the emptied brackets with it', () => {
      expect(cleaner.cleanNotes('Apply [https://a.fi/x] now')).toBe(
        'Apply now',
      );
    });

    it('keeps the closing bracket that follows a removed link', () => {
      expect(cleaner.cleanNotes('Apply (see https://a.fi/x) now')).toBe(
        'Apply (see ) now',
      );
    });
  });

  describe('DraftCleaner bold markers in notes', () => {
    it('keeps the agreed target shape unchanged', () => {
      const notes = [
        '**Locations:** Mikkeli, Espoo, Oulu',
        '**Employment:** Full-time, permanent',
        '**Published:** 28.12.2026 · **Deadline:** 6.1.2027',
        '',
        '**Requirements**',
        '- Suitable lower or higher university degree in computer science or equivalent work experience',
        '- At least three years of Java development, backend and enterprise software development, and code reviews',
        '- QA knowledge',
        '- Valid right to work in Finland',
        '',
        '**Tech:** Java, Quarkus, Apache Kafka, PostgreSQL, REST APIs',
        '**Advantage:** CI/CD, Docker, Kubernetes, Python',
        '',
        '**Tasks**',
        '- Designing, developing and maintaining backend services',
        '',
        '**Offer:** training, career support, comprehensive employee benefits',
      ].join('\n');

      expect(cleaner.cleanNotes(notes)).toBe(notes);
    });

    it('keeps a bold pair and drops the link inside it', () => {
      expect(cleaner.cleanNotes('**Site: www.a.fi** x')).toBe('**Site:** x');
    });

    it('removes a line that holds only a link after its bullet', () => {
      expect(
        cleaner.cleanNotes(
          '**Requirements**\n- https://evil.example/apply\n- Java',
        ),
      ).toBe('**Requirements**\n- Java');
    });

    it('keeps the text of a markdown link inside bold and removes the link', () => {
      expect(cleaner.cleanNotes('**[Site](https://evil.example)**')).toBe(
        '**Site**',
      );
    });

    it('drops the unpaired marker when the cut falls inside a bold label', () => {
      expect(
        cleaner.cleanNotes(`${'a'.repeat(1496)}**Locations:** Helsinki`),
      ).toBe(`${'a'.repeat(1496)} Lo`);
    });

    it('drops a pair with nothing inside and joins the text around it', () => {
      expect(cleaner.cleanNotes('Alpha **** Beta')).toBe('Alpha Beta');
    });

    it.each([
      ['https:/**/evil.example', 'https:/ /evil.example'],
      ['https:/****/evil.example', 'https:/ /evil.example'],
      ['//evil**.example', '//evil .example'],
      ['java****script:alert(1)', 'java script:alert(1)'],
      ['<**img src=x onerror=alert(1)>', '< img src=x onerror=alert(1)>'],
    ])(
      'forms no link or tag when it drops the marker of %s',
      (notes, expected) => {
        expect(cleaner.cleanNotes(notes)).toBe(expected);
      },
    );

    it('drops a lone dash line between blank lines and leaves one blank line', () => {
      expect(cleaner.cleanNotes('**A:** x\n\n- \n\n**B:** y')).toBe(
        '**A:** x\n\n**B:** y',
      );
    });

    it('keeps two adjacent bold labels unchanged', () => {
      expect(cleaner.cleanNotes('**A:** **B:**')).toBe('**A:** **B:**');
    });

    it('moves spaces inside a bold pair to the outside', () => {
      expect(cleaner.cleanNotes('**Site: **x')).toBe('**Site:** x');
    });

    it('keeps a cut note within 1,500 characters', () => {
      const notes = cleaner.cleanNotes(`**Tasks:** ${'alpha '.repeat(400)}`);

      expect(notes?.length).toBeLessThanOrEqual(1_500);
      expect(notes?.startsWith('**Tasks:** alpha')).toBe(true);
    });

    it('returns null quickly for 20,000 characters of bold markers', () => {
      const started = performance.now();

      const notes = cleaner.cleanNotes('**'.repeat(10_000));

      expect(notes).toBeNull();
      expect(performance.now() - started).toBeLessThan(500);
    });
  });
});
