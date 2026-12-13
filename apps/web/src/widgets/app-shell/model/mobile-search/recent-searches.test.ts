import { afterEach, describe, expect, it, vi } from 'vitest';
import { RECENT_SEARCHES_KEY_PREFIX } from '../../config/mobile-search';
import {
  addRecentSearch,
  clearStoredRecentSearches,
  normalizeRecentSearch,
  readRecentSearches,
  writeRecentSearches,
} from './recent-searches';

const USER = 'user-a';

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('normalizeRecentSearch', () => {
  it('trims the text and gives blank text as an empty string', () => {
    expect(normalizeRecentSearch('  Lumo Health  ')).toBe('Lumo Health');
    expect(normalizeRecentSearch('   ')).toBe('');
  });

  it('cuts a long search to the maximum length, without splitting a character', () => {
    const long = `${'a'.repeat(99)}😀extra`;

    expect(normalizeRecentSearch(long)).toBe(`${'a'.repeat(99)}😀`);
  });
});

describe('addRecentSearch', () => {
  it('puts the newest search first', () => {
    expect(addRecentSearch(['Acme'], 'Lumo')).toEqual(['Lumo', 'Acme']);
  });

  it('replaces an earlier search that differs only in case', () => {
    expect(addRecentSearch(['Acme', 'lumo'], 'LUMO')).toEqual(['LUMO', 'Acme']);
  });

  it('keeps the five newest searches', () => {
    const recent = ['e', 'd', 'c', 'b', 'a'];

    expect(addRecentSearch(recent, 'f')).toEqual(['f', 'e', 'd', 'c', 'b']);
  });
});

describe('readRecentSearches and writeRecentSearches', () => {
  it('returns what was written for the same user', () => {
    writeRecentSearches(USER, ['Lumo', 'Acme']);

    expect(readRecentSearches(USER)).toEqual(['Lumo', 'Acme']);
  });

  it('keeps each user’s list apart', () => {
    writeRecentSearches(USER, ['Lumo']);

    expect(readRecentSearches('user-b')).toEqual([]);
  });

  it('reads an empty list when nothing was saved', () => {
    expect(readRecentSearches(USER)).toEqual([]);
  });

  it('drops a stored repeat that differs only in case, keeping the first', () => {
    sessionStorage.setItem(
      `${RECENT_SEARCHES_KEY_PREFIX}${USER}`,
      JSON.stringify(['Lumo', 'lumo', 'Acme']),
    );

    expect(readRecentSearches(USER)).toEqual(['Lumo', 'Acme']);
  });

  it('reads an empty list from a value that is not JSON', () => {
    sessionStorage.setItem(`${RECENT_SEARCHES_KEY_PREFIX}${USER}`, '{not json');

    expect(readRecentSearches(USER)).toEqual([]);
  });

  it('reads an empty list from a value of another shape', () => {
    sessionStorage.setItem(
      `${RECENT_SEARCHES_KEY_PREFIX}${USER}`,
      JSON.stringify(['Lumo', 3, null]),
    );

    expect(readRecentSearches(USER)).toEqual([]);
  });

  it('reads an empty list when the stored list is longer than the limit', () => {
    sessionStorage.setItem(
      `${RECENT_SEARCHES_KEY_PREFIX}${USER}`,
      JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f']),
    );

    expect(readRecentSearches(USER)).toEqual([]);
  });

  it('reads an empty list when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(readRecentSearches(USER)).toEqual([]);
  });

  it('ignores a write that storage refuses', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(() => {
      writeRecentSearches(USER, ['Lumo']);
    }).not.toThrow();
  });
});

describe('clearStoredRecentSearches', () => {
  it('removes the saved list of one user only', () => {
    writeRecentSearches(USER, ['Lumo']);
    writeRecentSearches('user-b', ['Acme']);

    clearStoredRecentSearches(USER);

    expect(readRecentSearches(USER)).toEqual([]);
    expect(readRecentSearches('user-b')).toEqual(['Acme']);
  });
});
