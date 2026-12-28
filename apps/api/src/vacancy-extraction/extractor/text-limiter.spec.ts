import { TextLimiter } from './text-limiter.js';

describe('TextLimiter', () => {
  const limiter = new TextLimiter();

  describe('TextLimiter.keepFirst', () => {
    it('returns the text unchanged when it is within the limit', () => {
      expect(limiter.keepFirst('abc', 3)).toBe('abc');
    });

    it('drops a high surrogate at the end so that no pair is split', () => {
      expect(limiter.keepFirst('ab😀', 3)).toBe('ab');
    });
  });

  describe('TextLimiter.dropLast', () => {
    it('removes at least the given number of units from the end', () => {
      expect(limiter.dropLast('abcdef', 2)).toBe('abcd');
    });
  });

  describe('TextLimiter.cutAtWordBoundary', () => {
    it('returns the text unchanged when it is within the limit', () => {
      expect(limiter.cutAtWordBoundary('one two', 10)).toBe('one two');
    });

    it('drops the unfinished word when the cut falls inside it', () => {
      expect(limiter.cutAtWordBoundary('one two three', 9)).toBe('one two');
    });

    it('drops the trailing space when the cut ends right after a word', () => {
      expect(limiter.cutAtWordBoundary('one two three', 8)).toBe('one two');
    });

    it('cuts a text without spaces hard', () => {
      expect(limiter.cutAtWordBoundary('abcdefgh', 3)).toBe('abc');
    });
  });
});
