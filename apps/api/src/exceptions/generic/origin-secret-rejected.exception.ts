import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';

/**
 * A request reached the API without the trusted proxy's origin secret, so it did not
 * come through the proxy. Rejected before CORS, body parsing, rate limiting and guards run.
 * The default `forbidden` detail is sent; nothing about the secret is revealed.
 */
export class OriginSecretRejectedException extends DomainException {
  readonly errorType = ErrorType.FORBIDDEN;
}
