import type { ErrorType } from '../enums/error-type.enum.js';

/** The error type and, optionally, a detail text decided for an exception. */
export interface Classification {
  type: ErrorType;
  detail?: string;
}
