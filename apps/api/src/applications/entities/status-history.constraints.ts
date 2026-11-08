/** Foreign key from `status_history.application_id` to `applications.id`, cascading on delete. */
export const STATUS_HISTORY_APPLICATION_FOREIGN_KEY =
  'FK_status_history_application_id';

/**
 * Index on `status_history (application_id, changed_at)`: serves the chronological
 * history of one application and the cascade from `applications`.
 */
export const STATUS_HISTORY_APPLICATION_CHANGED_AT_INDEX =
  'IDX_status_history_application_id_changed_at';
