/** How many recent searches are kept for each user. */
export const RECENT_SEARCH_LIMIT = 5;

/** The longest recent search kept, in characters. A longer search is cut before it is saved. */
export const RECENT_SEARCH_MAX_LENGTH = 100;

/** The sessionStorage key is this prefix and the user id, so each user keeps a separate list. */
export const RECENT_SEARCHES_KEY_PREFIX = 'job-tracker.recent-searches.';
