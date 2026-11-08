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
] as const;

describe('SINGLE_LINE_TEXT_PATTERN', () => {
  it.each(FORBIDDEN_CONTROL_CHARACTERS)('rejects %s', (_name, text) => {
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

  it.each(LINE_BREAK_AND_TAB_TEXTS)('accepts %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(true);
  });

  it.each(PRINTABLE_TEXTS)('accepts %s', (_name, text) => {
    expect(MULTI_LINE_TEXT_PATTERN.test(text)).toBe(true);
  });
});

describe('text pattern messages', () => {
  it('names the property and forbids all control characters for single-line text', () => {
    expect(SINGLE_LINE_TEXT_MESSAGE).toBe(
      '$property must not contain control characters',
    );
  });

  it('names the property and allows tab and line breaks for multi-line text', () => {
    expect(MULTI_LINE_TEXT_MESSAGE).toBe(
      '$property must not contain control characters other than tab and line breaks',
    );
  });
});
