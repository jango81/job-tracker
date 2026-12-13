import { z } from 'zod';
import {
  RECENT_SEARCH_LIMIT,
  RECENT_SEARCH_MAX_LENGTH,
  RECENT_SEARCHES_KEY_PREFIX,
} from '../../config/mobile-search';

/**
 * What is stored under the key. Anything else in storage is treated as no entries: the list is
 * a convenience, so a corrupt value must not break the search.
 */
const storedSearchesSchema = z
  .array(z.string().trim().min(1).max(RECENT_SEARCH_MAX_LENGTH))
  .max(RECENT_SEARCH_LIMIT);

function storageKey(userId: string): string {
  return `${RECENT_SEARCHES_KEY_PREFIX}${userId}`;
}

/** The text as it is kept: trimmed, and cut to the maximum length. Blank text gives "". */
export function normalizeRecentSearch(text: string): string {
  return Array.from(text.trim())
    .slice(0, RECENT_SEARCH_MAX_LENGTH)
    .join('')
    .trim();
}

/**
 * Puts a search first in the list. An earlier entry that differs only in case is replaced, so the
 * list has no duplicates, and the list keeps the newest searches only.
 */
export function addRecentSearch(
  recent: readonly string[],
  search: string,
): string[] {
  const key = search.toLowerCase();
  return [
    search,
    ...recent.filter((entry) => entry.toLowerCase() !== key),
  ].slice(0, RECENT_SEARCH_LIMIT);
}

/** The list without repeats that differ only in case. The first of each repeat is kept. */
function withoutRepeats(searches: string[]): string[] {
  const seen = new Set<string>();
  return searches.filter((search) => {
    const key = search.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The searches the user saved in this tab. Storage can be blocked or hold a value that is not
 * ours; both read as an empty list. The entries are never logged.
 */
export function readRecentSearches(userId: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(storageKey(userId));
    if (raw === null) return [];
    const parsed = storedSearchesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? withoutRepeats(parsed.data) : [];
  } catch {
    return [];
  }
}

/** Saves the list. A blocked or full storage is ignored: the search still works without it. */
export function writeRecentSearches(userId: string, searches: string[]): void {
  try {
    window.sessionStorage.setItem(storageKey(userId), JSON.stringify(searches));
  } catch {
    // The list is kept only for this view.
  }
}

/** Removes the saved list. A blocked storage is ignored, as in `writeRecentSearches`. */
export function clearStoredRecentSearches(userId: string): void {
  try {
    window.sessionStorage.removeItem(storageKey(userId));
  } catch {
    // Nothing was saved, so there is nothing to remove.
  }
}
