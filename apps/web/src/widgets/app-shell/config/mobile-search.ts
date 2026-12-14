import { userStoragePrefix } from '@/shared/lib';

/** How many recent searches are kept for each user. */
export const RECENT_SEARCH_LIMIT = 5;

/** The longest recent search kept, in characters. A longer search is cut before it is saved. */
export const RECENT_SEARCH_MAX_LENGTH = 100;

/** The namespace of the recent searches in the user's session storage (see `@/shared/lib`). */
export const RECENT_SEARCHES_NAMESPACE = 'recent-searches';

/** The start of the session storage key of the recent searches; the user id follows it. */
export const RECENT_SEARCHES_KEY_PREFIX = userStoragePrefix(
  RECENT_SEARCHES_NAMESPACE,
);
