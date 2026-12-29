import { NotesLanguageChecker } from './notes-language.checker.js';

describe('NotesLanguageChecker.findWords', () => {
  const checker = new NotesLanguageChecker();

  it('returns the whole word that starts with a stem', () => {
    expect(checker.findWords('Kokemusta vaaditaan.', ['kokemu'])).toEqual([
      'Kokemusta',
    ]);
  });

  it('returns each word once, ignoring case', () => {
    expect(checker.findWords('kokemusta ja Kokemusta', ['kokemu'])).toEqual([
      'kokemusta',
    ]);
  });

  it('treats ä and ö as letters, so a stem after them is not at the start of a word', () => {
    expect(checker.findWords('ökokemusta', ['kokemu'])).toEqual([]);
  });

  it('finds a stem written with ä or ö at its start', () => {
    expect(checker.findWords('Työ on hybridi', ['työ'])).toEqual(['Työ']);
  });

  it('finds a stem after a hyphen, since a hyphen is not a letter', () => {
    expect(checker.findWords('B-ajokortti', ['ajokort'])).toEqual([
      'ajokortti',
    ]);
  });

  it('treats the characters of a stem as plain text, not as regular expression syntax', () => {
    expect(checker.findWords('aab', ['a+b'])).toEqual([]);
    expect(checker.findWords('a+b-test', ['a+b'])).toEqual(['a+b']);
  });

  it('returns nothing when the notes hold no listed stem', () => {
    expect(
      checker.findWords('Helsinki, hybrid, full-time.', ['kokemu']),
    ).toEqual([]);
  });

  it('returns nothing when no stems are listed', () => {
    expect(checker.findWords('Kokemusta vaaditaan.', [])).toEqual([]);
  });
});
