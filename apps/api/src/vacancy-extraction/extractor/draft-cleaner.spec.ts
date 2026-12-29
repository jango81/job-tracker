import { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';
import { NotesComposer } from './notes-composer.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';
import { DraftCleaner } from './draft-cleaner.js';

/** Builds the cleaner with real helpers. */
function buildCleaner(): DraftCleaner {
  return new DraftCleaner(new TextLimiter(), new TextSanitizer());
}

/** Composes the notes of cleaned facts, as the extractor does. */
function composeNotes(
  cleaner: DraftCleaner,
  facts: VacancyFacts,
): string | null {
  const composer = new NotesComposer(new TextLimiter());
  return composer.compose(
    cleaner.cleanFacts(facts).facts,
    ExtractionLanguage.ENGLISH,
  ).notes;
}

/** Longest company name the tests check against. */
const LINE_LIMIT = 200;

/** Facts with nothing in them; tests override only the fields they need. */
const NO_FACTS: VacancyFacts = {
  status: null,
  location: null,
  employment: null,
  salary: null,
  published: null,
  deadline: null,
  startDate: null,
  requirements: [],
  tech: [],
  advantages: [],
  tasks: [],
  offer: [],
  other: [],
};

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

    it('rejects a one-line value far above its limit without scanning it', () => {
      expect(cleaner.cleanLine('<!--'.repeat(100_000), 200)).toBeNull();
    });

    it('removes a comment from a one-line value', () => {
      expect(cleaner.cleanLine('<!-- note --> Acme Oy', 200)).toBe('Acme Oy');
    });

    it('leaves no opening bracket of an unclosed comment in a one-line value', () => {
      expect(cleaner.cleanLine('Acme <!-- oops', 200)).not.toContain('<');
    });

    it('keeps a trademark sign in a one-line value', () => {
      expect(cleaner.cleanLine('Acme™ Oy', 200)).toBe('Acme™ Oy');
    });
  });

  describe('DraftCleaner.cleanFactValue', () => {
    it('turns line breaks and runs of spaces into single spaces', () => {
      expect(cleaner.cleanFactValue('First  line \r\n\r\nSecond')).toBe(
        'First line Second',
      );
    });

    it('keeps the text of markdown links and removes bare links', () => {
      expect(
        cleaner.cleanFactValue(
          'See [the team](https://example.test/team) at www.example.test',
        ),
      ).toBe('See the team at');
    });

    it('returns null when only links are left', () => {
      expect(cleaner.cleanFactValue('https://a.example/x')).toBeNull();
    });

    it('keeps the text of a long run of unclosed tags and drops their opening brackets', () => {
      // The raw input is cut to 1,000 characters first: 500 unclosed tags remain.
      expect(cleaner.cleanFactValue('<a'.repeat(50_000))).toBe(
        'a '.repeat(499) + 'a',
      );
    });
  });

  describe('DraftCleaner.cleanFacts', () => {
    it('cleans each text field and each list item to one line', () => {
      const result = cleaner.cleanFacts({
        ...NO_FACTS,
        location: '**Helsinki**',
        requirements: ['- Python', '**Java**'],
      });

      expect(result).toEqual({
        facts: {
          ...NO_FACTS,
          location: 'Helsinki',
          requirements: ['Python', 'Java'],
        },
        shortened: false,
      });
    });

    it('drops list items that have nothing left after cleaning', () => {
      const result = cleaner.cleanFacts({ ...NO_FACTS, tech: ['<br>', 'Go'] });

      expect(result.facts.tech).toEqual(['Go']);
    });

    it('cuts a raw value to 1,000 characters and marks the facts as shortened', () => {
      const result = cleaner.cleanFacts({
        ...NO_FACTS,
        location: 'alpha '.repeat(300),
      });

      expect(result.facts.location).toBe('alpha '.repeat(166) + 'alph');
      expect(result.shortened).toBe(true);
    });

    it('reads at most 50 items of a list and marks the facts as shortened', () => {
      const items = Array.from(
        { length: 51 },
        (_, index) => `Item ${index + 1}`,
      );

      const result = cleaner.cleanFacts({ ...NO_FACTS, other: items });

      expect(result.facts.other).toHaveLength(50);
      expect(result.facts.other[49]).toBe('Item 50');
      expect(result.shortened).toBe(true);
    });

    it('stays fast on 2 MB of raw text in one field', () => {
      const started = performance.now();

      const result = cleaner.cleanFacts({
        ...NO_FACTS,
        location: 'x<'.repeat(1_000_000),
      });

      expect(performance.now() - started).toBeLessThan(500);
      expect(result.facts.location?.length ?? 0).toBeLessThanOrEqual(1_000);
      expect(result.shortened).toBe(true);
    });
  });

  describe('DraftCleaner markup and link rules', () => {
    it('removes a tag that is only exposed after another tag is removed', () => {
      expect(
        cleaner.cleanFactValue('<img<b> src=x onerror=alert(1)>'),
      ).toBeNull();
    });

    it('does not let a markdown link rebuild a tag around an image handler', () => {
      expect(
        cleaner.cleanFactValue('<[img](x) src=x onerror=alert(1)>'),
      ).toBeNull();
    });

    it('does not let a markdown link rebuild a script tag', () => {
      expect(cleaner.cleanFactValue('<[script](x)>')).toBeNull();
    });

    it('drops a stray bracket that could open a tag', () => {
      expect(cleaner.cleanFactValue('Remote <script src=x')).toBe(
        'Remote script src=x',
      );
    });

    it('keeps plain comparisons readable', () => {
      expect(cleaner.cleanFactValue('Less than < 5 years, 3 > 2')).toBe(
        'Less than < 5 years, 3 > 2',
      );
    });

    it('keeps ordinary technical text unchanged', () => {
      const text = 'Stack: Node.js, 24/7, C++, m/w/d, Salary: 4.027 EUR';

      expect(cleaner.cleanFactValue(text)).toBe(text);
    });

    it.each([
      ['javascript:', 'Apply javascript:alert(1) now'],
      ['data:', 'See data:text/html,hello here'],
      ['mailto:', 'Write mailto:jobs@acme.example today'],
      ['hxxps:', 'Visit hxxps://acme.example now'],
      ['ftp:', 'Files at ftp://acme.example/x now'],
      ['protocol-relative', 'Go to //evil.example/apply now'],
    ])('removes a %s link from the notes', (_case, text) => {
      expect(cleaner.cleanFactValue(text)).not.toMatch(
        /javascript|data:|mailto|hxxps|ftp|evil|acme\.example/i,
      );
    });

    it('removes a link written with full-width characters', () => {
      expect(
        cleaner.cleanFactValue('Apply ｈｔｔｐｓ：／／evil.example now'),
      ).toBe('Apply now');
    });

    it('removes a link split by zero-width characters', () => {
      expect(
        cleaner.cleanFactValue('Apply ht\u200Btp://evil.example now'),
      ).toBe('Apply now');
    });

    it.each([
      ['Big data: Spark, Kafka'],
      ['Metadata: yes'],
      ['Tel: 040 123'],
      ['Profile: senior'],
      ['Stack/data: SQL'],
    ])('keeps the plain text %s unchanged', (text) => {
      expect(cleaner.cleanFactValue(text)).toBe(text);
    });

    // Changed from expecting 'Call today': `tel:` is no longer a link, so the number stays readable.
    it('keeps a phone number written after tel: readable', () => {
      expect(cleaner.cleanFactValue('Call tel:+358401234 today')).toBe(
        'Call tel:+358401234 today',
      );
    });

    it('removes a scheme link that starts a word after a comma', () => {
      expect(cleaner.cleanFactValue('Apply,https://acme.example now')).toBe(
        'Apply, now',
      );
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
      expect(cleaner.cleanFactValue(text)).toBe(text);
    });

    it('keeps a mailto: without an address as text', () => {
      expect(cleaner.cleanFactValue('Write mailto: us now')).toBe(
        'Write mailto: us now',
      );
    });

    it('removes a bare hxxp: link', () => {
      expect(cleaner.cleanFactValue('See hxxp:acme now')).toBe('See now');
    });

    it('removes a data: link that carries a MIME type', () => {
      expect(cleaner.cleanFactValue('See data:text/html,hello here')).toBe(
        'See here',
      );
    });

    it('keeps superscripts, fractions and trademark signs as the page writes them', () => {
      const text = '10³ years, 1½ years, m², Acme™ Oy';

      expect(cleaner.cleanFactValue(text)).toBe(text);
    });

    it('folds full-width ASCII letters and digits to ASCII', () => {
      expect(cleaner.cleanFactValue('ＡＢＣ １２３')).toBe('ABC 123');
    });

    it('folds the ideographic space to a plain space', () => {
      expect(cleaner.cleanFactValue('Acme\u3000Oy now')).toBe('Acme Oy now');
    });

    it('removes a link in round brackets and the emptied brackets with it', () => {
      expect(cleaner.cleanFactValue('Contact (https://a.fi/x) now')).toBe(
        'Contact now',
      );
    });

    it('removes a link in square brackets and the emptied brackets with it', () => {
      expect(cleaner.cleanFactValue('Apply [https://a.fi/x] now')).toBe(
        'Apply now',
      );
    });

    it('keeps the closing bracket that follows a removed link', () => {
      expect(cleaner.cleanFactValue('Apply (see https://a.fi/x) now')).toBe(
        'Apply (see ) now',
      );
    });
  });

  describe('DraftCleaner bold markers and bullets', () => {
    it('turns each bold marker into a space and removes the link after it', () => {
      expect(cleaner.cleanFactValue('**Site: www.a.fi** x')).toBe('Site: x');
    });

    it('keeps the text of a markdown link inside bold and removes the link', () => {
      expect(cleaner.cleanFactValue('**[Site](https://evil.example)**')).toBe(
        'Site',
      );
    });

    it('turns a bold pair with nothing inside into one space', () => {
      expect(cleaner.cleanFactValue('Alpha **** Beta')).toBe('Alpha Beta');
    });

    it.each([
      ['https:/**/evil.example', 'https:/ /evil.example'],
      ['https:/****/evil.example', 'https:/ /evil.example'],
      ['//evil**.example', '//evil .example'],
      ['java****script:alert(1)', 'java script:alert(1)'],
      ['<**img src=x onerror=alert(1)>', '< img src=x onerror=alert(1)>'],
    ])(
      'forms no link or tag when it turns the marker of %s into a space',
      (value, expected) => {
        expect(cleaner.cleanFactValue(value)).toBe(expected);
      },
    );

    it('removes a bare link that runs through bold markers to its end', () => {
      expect(cleaner.cleanFactValue('https://a.fi**-//evil.com/x')).toBeNull();
    });

    it('keeps two adjacent bold labels as text', () => {
      expect(cleaner.cleanFactValue('**A:** **B:**')).toBe('A: B:');
    });

    it('collapses the spaces that bold markers leave around a label', () => {
      expect(cleaner.cleanFactValue('**Site: **x')).toBe('Site: x');
    });

    it.each([
      ['- Java, Kotlin', 'Java, Kotlin'],
      ['• Python', 'Python'],
      ['* Go', 'Go'],
      ['- - Java', 'Java'],
      ['**- Java**', 'Java'],
    ])('removes the leading bullet of %s', (value, expected) => {
      expect(cleaner.cleanFactValue(value)).toBe(expected);
    });

    it('returns null for a value that is only a bullet', () => {
      expect(cleaner.cleanFactValue('-')).toBeNull();
    });

    it('returns null quickly for 20,000 characters of bold markers', () => {
      const started = performance.now();

      const value = cleaner.cleanFactValue('**'.repeat(10_000));

      expect(value).toBeNull();
      expect(performance.now() - started).toBeLessThan(500);
    });
  });
  describe('DraftCleaner.cleanFacts shortened flag', () => {
    it('marks the facts as shortened when a value does not settle within the pass limit', () => {
      // Each pass removes one trailing scheme; nine schemes need nine passes, one more than the limit.
      const result = cleaner.cleanFacts({
        ...NO_FACTS,
        location: 'javascript: '.repeat(9),
      });

      expect(result).toEqual({
        facts: { ...NO_FACTS, location: null },
        shortened: true,
      });
    });

    it('does not mark the facts as shortened when a value settles within the pass limit', () => {
      const result = cleaner.cleanFacts({
        ...NO_FACTS,
        location: 'Helsinki ' + 'javascript: '.repeat(7),
      });

      expect(result).toEqual({
        facts: { ...NO_FACTS, location: 'Helsinki' },
        shortened: false,
      });
    });
  });

  describe('DraftCleaner fact values that join into links', () => {
    it('removes a scheme that ends a value', () => {
      expect(cleaner.cleanFactValue('Benefits javascript:')).toBe('Benefits');
    });

    it('writes the closing bracket of a markdown link with a space before the parenthesis', () => {
      expect(cleaner.cleanFactValue('here](evil.com/login)')).toBe(
        'here] (evil.com/login)',
      );
    });

    it('keeps normal brackets such as Java [required]', () => {
      expect(cleaner.cleanFactValue('Java [required]')).toBe('Java [required]');
    });
  });

  describe('DraftCleaner invisible characters', () => {
    it.each([
      ['a soft hyphen', '\u00AD'],
      ['the Mongolian vowel separator', '\u180E'],
      ['the invisible function application', '\u2061'],
    ])(
      'removes %s, so the scheme is a link that is removed',
      (_name, character) => {
        // The link runs to the closing bracket, which stays as text.
        expect(
          cleaner.cleanFactValue('java' + character + 'script:alert(1)'),
        ).toBe(')');
      },
    );

    it('removes a soft hyphen from a company name', () => {
      expect(cleaner.cleanLine('Engi\u00ADneer Oy', 200)).toBe('Engineer Oy');
    });
  });

  describe('DraftCleaner joined notes', () => {
    it('keeps a scheme that ends one item out of the notes, so it cannot start a link', () => {
      expect(
        composeNotes(cleaner, {
          ...NO_FACTS,
          offer: ['javascript:', 'alert(1)'],
        }),
      ).toBe('**Offer:** alert(1)');
    });

    it('writes a link closer that two items would form as a plain bracket and parenthesis', () => {
      expect(
        composeNotes(cleaner, {
          ...NO_FACTS,
          offer: ['[click', 'here](evil.com/login)'],
        }),
      ).toBe('**Offer:** [click; here] (evil.com/login)');
    });

    it('keeps normal brackets in the final notes', () => {
      expect(
        composeNotes(cleaner, { ...NO_FACTS, offer: ['Java [required]'] }),
      ).toBe('**Offer:** Java [required]');
    });
  });
});
