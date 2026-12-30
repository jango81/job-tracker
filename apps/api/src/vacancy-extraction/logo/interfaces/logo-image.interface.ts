import type { LogoImageType } from '../enums/logo-image-type.enum.js';

/** A downloaded image that passed the checks. */
export interface LogoImage {
  /** Original bytes of the file up to its end; anything appended to it is cut off. */
  readonly bytes: Buffer;
  /** Format by the signature, not by what the server declared. */
  readonly type: LogoImageType;
}
