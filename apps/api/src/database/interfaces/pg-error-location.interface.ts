/** Schema object names a pg driver error may carry; never user data. */
export interface PgErrorLocation {
  table?: string;
  column?: string;
  constraint?: string;
}
