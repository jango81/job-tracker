import {
  MULTI_LINE_TEXT_MESSAGE,
  MULTI_LINE_TEXT_PATTERN,
  SINGLE_LINE_TEXT_MESSAGE,
  SINGLE_LINE_TEXT_PATTERN,
} from './text-patterns.js';

/** One character from each control range that both patterns must reject. */
const FORBIDDEN_CONTROL_CHARACTERS = [
  ['NUL', 'a\u0000b'],
  ['DEL', 'a\u007Fb'],
  ['C1 control (U+0085)', 'a\u0085b'],
  ['C1 control (U+009F)', 'a\u009Fb'],
] as const;

/** One character from each bidirectional formatting range that both patterns must reject. */
const FORBIDDEN_BIDI_CHARACTERS = [
  ['LRM (U+200E)', 'a\u200Eb'],
  ['RLM (U+200F)', 'a\u200Fb'],
  ['LRE (U+202A)', 'a\u202Ab'],
  ['RLO (U+202E)', 'Acme\u202Egnp.exe'],
  ['LRI (U+2066)', 'a\u2066b'],
  ['PDI (U+2069)', 'a\u2069b'],
] as const;

/** Whitespace controls that only the multi-line pattern accepts. */
const LINE_BREAK_AND_TAB_TEXTS = [
  ['tab', 'a\tb'],
  ['line feed', 'a\nb'],
  ['CRLF', 'a\r\nb'],
] as const;

/** Text with no control characters that both patterns must accept. */
const PRINTABLE_TEXTS = [
  ['plain ASCII', 'Acme Corp'],
  ['emoji', 'Rocket 🚀 launch'],
  ['non-Latin text', 'Компанія Привіт 日本語'],
  ['right-to-left text', 'שלום עולם مرحبا'],
  ['an emoji sequence with a zero-width joiner', 'Team 👩\u200D💻'],
  ['a soft hyphen', 'Engi\u00ADneer'],
  ['a character next to the bidi ranges (U+2070)', 'x\u2070'],
] as const;

describe('SINGLE_LINE_TEXT_PATTERN', () => {
  it.each(FORBIDDEN_CONTROL_CHARACTERS)('rejects %s', (_name, text) => {
    expect(SINGLE_LINE_TEXT_PATTERN.test(text)).toBe(false);
  });

  it.each(FORBIDDEN_BIDI_CHARACTERS)('rejects %s', (_name, text) => {
    expect(SINGLE_LINE_TEXT_PATTERN.test(text)).toBe(false);
  });

  it.each(LINE_BREAK_AND_TAB_TEXTS)('rejects %s', (_name, text) => {
    expect(SINGLE_LINE_TEXT_PATTERN.test(text)).toBe(false);
  });

  it.each(PRINTABLE_TEXTS)('accepts %s', (_name, text) => {
    expect(SINGLE_LINE_TEXT_PATTERN.test(text)).toBe(true);
  });
});

describe('MULTI_LINE_TEXT_PATTERN', () => {
  it.each(FORBIDDEN_CONTROL_CHARACTERS)('rejects %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(false);
  });

  it.each(FORBIDDEN_BIDI_CHARACTERS)('rejects %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(false);
  });

  it('rejects a bidi override on the second line', () => {
    expect(MULTI_LINE_TEXT_PATTERN.test('First line\nSecond \u202E line')).toBe(
      false,
    );
  });

  it.each(LINE_BREAK_AND_TAB_TEXTS)('accepts %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(true);
  });

  it.each(PRINTABLE_TEXTS)('accepts %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(true);
  });
});

describe('text pattern messages', () => {
  it('names the property and forbids control and bidi characters for single-line text', () => {
    expect(SINGLE_LINE_TEXT_MESSAGE).toBe(
      '$property must not contain control characters or bidirectional formatting characters',
    );
  });

  it('names the property and allows tab and line breaks for multi-line text', () => {
    expect(MULTI_LINE_TEXT_MESSAGE).toBe(
      '$property must not contain control characters other than tab and line breaks, or bidirectional formatting characters',
    );
  });
});
