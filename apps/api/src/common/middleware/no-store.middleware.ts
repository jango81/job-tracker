import type { NextFunction, Response } from 'express';

/** Cache-Control value that stops every cache, shared or private, from storing a response. */
const CACHE_CONTROL_NO_STORE = 'no-store';

/**
 * Sets `Cache-Control: no-store` on every response. The API answers only private data
 * (applications, tokens, sessions), and production responses pass through Vercel's CDN,
 * which may honour upstream cache headers. Registered early in `configureApp`, so it also
 * covers errors, 404s, CORS preflights and the liveness route. Route handlers that set
 * their own `Cache-Control` must keep `no-store` in the final value.
 */
export class NoStoreMiddleware {
  /**
   * Adds the header, then passes the request on. Arrow function so it can be passed to
   * `app.use` without losing `this`.
   *
   * The request argument is not used, so it is typed `unknown`.
   */
  readonly handle = (
    _req: unknown,
    res: Pick<Response, 'setHeader'>,
    next: NextFunction,
  ): void => {
    res.setHeader('Cache-Control', CACHE_CONTROL_NO_STORE);
    next();
  };
}
