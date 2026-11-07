/** One invalid field of a request. */
export interface FieldProblem {
  /** JSON Pointer (RFC 6901, fragment form) to the field, for example `#/contacts/0/email`. */
  pointer: string;
  /** What is wrong with the field. Never contains the rejected value. */
  detail: string;
}
