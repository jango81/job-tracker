import { ErrorType } from './enums/error-type.enum.js';
import type { ErrorTypeInfo } from './interfaces/error-type-info.interface.js';

/**
 * Catalog of all error types, the single source of truth for status and title.
 * `Record<ErrorType, ...>` makes the compiler reject a type without an entry.
 * Keep it in sync with the catalog table in `apps/api/docs/errors.md`.
 */
export const ERROR_TYPES: Record<ErrorType, ErrorTypeInfo> = {
  [ErrorType.VALIDATION_ERROR]: {
    status: 400,
    title: 'Request validation failed',
  },
  [ErrorType.UNAUTHENTICATED]: {
    status: 401,
    title: 'Authentication required',
  },
  [ErrorType.FORBIDDEN]: { status: 403, title: 'Forbidden' },
  [ErrorType.APPLICATION_NOT_FOUND]: {
    status: 404,
    title: 'Application not found',
  },
  [ErrorType.RESOURCE_NOT_FOUND]: { status: 404, title: 'Resource not found' },
  [ErrorType.CONFLICT]: { status: 409, title: 'Conflict' },
  [ErrorType.PAYLOAD_TOO_LARGE]: { status: 413, title: 'Payload too large' },
  [ErrorType.RATE_LIMITED]: { status: 429, title: 'Too many requests' },
  [ErrorType.INTERNAL_ERROR]: {
    status: 500,
    title: 'Internal server error',
  },
  [ErrorType.SERVICE_UNAVAILABLE]: {
    status: 503,
    title: 'Service unavailable',
  },
  [ErrorType.VACANCY_PAGE_UNAVAILABLE]: {
    status: 422,
    title: 'Vacancy page unavailable',
  },
  [ErrorType.VACANCY_NOT_RECOGNIZED]: {
    status: 422,
    title: 'Vacancy not recognized',
  },
};
