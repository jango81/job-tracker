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

    it('finishes on a long run of unclosed tags without losing the text', () => {
      expect(cleaner.cleanNotes('<a'.repeat(50_000))).toBe('<a'.repeat(750));
    });
  });
});
