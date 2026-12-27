/** Unique constraint on `sessions.refresh_token_hash`. */
export const SESSIONS_REFRESH_TOKEN_HASH_UNIQUE =
  'UQ_sessions_refresh_token_hash';

/** Index on `sessions (user_id)`: per-user lookups and the cascade from `users`. */
export const SESSIONS_USER_ID_INDEX = 'IDX_sessions_user_id';

/**
 * Index on `sessions (previous_refresh_token_hash)`: lets logout find the session by the
 * token it held before the last rotation.
 */
export const SESSIONS_PREVIOUS_REFRESH_TOKEN_HASH_INDEX =
  'IDX_sessions_previous_refresh_token_hash';

/** Foreign key from `sessions.user_id` to `users.id`, cascading on delete. */
export const SESSIONS_USER_FOREIGN_KEY = 'FK_sessions_user_id';
