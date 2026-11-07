/**
 * A row returned by `DELETE FROM sessions ... RETURNING id, user_id`. Raw query results
 * use the database column names, not the entity property names.
 */
export interface DeletedSessionRow {
  id: string;
  user_id: string;
}
