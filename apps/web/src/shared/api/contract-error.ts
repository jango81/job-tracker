/**
 * One problem found by zod in a response. Only the path, the zod code and the zod message are
 * kept: the rejected value is never copied, so the error cannot leak response data.
 */
export interface ContractIssue {
  readonly path: readonly (string | number)[];
  readonly code: string;
  readonly message: string;
}

/**
 * A response that does not match its zod schema. It is already logged by `parseResponse`, so
 * global error handlers must not log it again. It is a contract break, not a transient failure,
 * so it must not be retried.
 */
export class ContractError extends Error {
  readonly endpoint: string;
  readonly issues: readonly ContractIssue[];

  constructor(endpoint: string, issues: readonly ContractIssue[]) {
    super(`Response of ${endpoint} does not match its contract`);
    this.name = 'ContractError';
    this.endpoint = endpoint;
    this.issues = issues;
  }
}
