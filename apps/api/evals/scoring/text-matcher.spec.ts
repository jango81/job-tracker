import { TextMatcher } from './text-matcher.js';

describe('TextMatcher', () => {
  const matcher = new TextMatcher();

  describe('TextMatcher.sameValue', () => {
    it('treats two nulls as the same value', () => {
      expect(matcher.sameValue(null, null)).toBe(true);
    });

    it('treats a value and null as different', () => {
      expect(matcher.sameValue('Acme Oy', null)).toBe(false);
    });

    it('ignores case, punctuation and spacing', () => {
      expect(matcher.sameValue('ACME,   oy!', 'Acme Oy')).toBe(true);
    });

    it('treats letters with diacritics as their plain form', () => {
      expect(matcher.sameValue('Ōura', 'Oura')).toBe(true);
    });

    it('does not accept a different word', () => {
      expect(matcher.sameValue('Acme Ltd', 'Acme Oy')).toBe(false);
    });
  });

  describe('TextMatcher.containsWholeWords', () => {
    it('finds a value as whole words', () => {
      expect(
        matcher.containsWholeWords('Hiring at Acme Oy today', 'Acme Oy'),
      ).toBe(true);
    });

    it('does not find a value inside a longer word', () => {
      expect(matcher.containsWholeWords('Oyster is hiring', 'Oy')).toBe(false);
    });

    it('does not find an empty value', () => {
      expect(matcher.containsWholeWords('anything', '  ')).toBe(false);
    });
  });
});
