import type { LogoResult } from '../enums/logo-result.enum.js';

/** Why no logo image was loaded. */
export type LogoLoadFailure =
  | LogoResult.OFF
  | LogoResult.NONE
  | LogoResult.NOT_LOADED
  | LogoResult.BAD_IMAGE;

/**
 * The result of loading the logo of a posting: the WebP bytes, or the reason there are none.
 * It is never a rejection; every problem ends as a failure here.
 */
export type LogoLoad =
  | { readonly image: Buffer }
  | { readonly image: null; readonly failure: LogoLoadFailure };
