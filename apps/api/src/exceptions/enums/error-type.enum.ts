/**
 * Stable identifiers of the error types in the API error catalog. The value is the
 * slug at the end of the `type` URI of a problem document, for example
 * `https://job-tracker.example/errors/validation-error`. Values are never renamed or
 * reused (see `apps/api/docs/errors.md`).
 */
export enum ErrorType {
  VALIDATION_ERROR = 'validation-error',
  UNAUTHENTICATED = 'unauthenticated',
  FORBIDDEN = 'forbidden',
  APPLICATION_NOT_FOUND = 'application-not-found',
  RESOURCE_NOT_FOUND = 'resource-not-found',
  CONFLICT = 'conflict',
  PAYLOAD_TOO_LARGE = 'payload-too-large',
  RATE_LIMITED = 'rate-limited',
  INTERNAL_ERROR = 'internal-error',
  SERVICE_UNAVAILABLE = 'service-unavailable',
  VACANCY_PAGE_UNAVAILABLE = 'vacancy-page-unavailable',
  VACANCY_NOT_RECOGNIZED = 'vacancy-not-recognized',
}
