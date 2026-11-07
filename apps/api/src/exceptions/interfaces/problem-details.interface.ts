import type { FieldProblem } from './field-problem.interface.js';

/** An RFC 9457 problem document as sent to the client. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  requestId: string;
  errors?: FieldProblem[];
  /** Whole seconds until a retry is allowed; mirrors the `Retry-After` header. */
  retryAfterSeconds?: number;
}
