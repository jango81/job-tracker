import { Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Request } from 'express';
import { HEALTH_LIVE_PATH, ORIGIN_SECRET_HEADER } from '@/common/constants.js';
import { OriginSecretRejectedException } from '@/exceptions/generic/origin-secret-rejected.exception.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

/** Lower-case form of the header name, as Node exposes it on `req.headers`. */
const ORIGIN_SECRET_HEADER_KEY = ORIGIN_SECRET_HEADER.toLowerCase();

/** Longest path written to the rejection log; longer paths are cut, so a log line stays small. */
const MAX_LOGGED_PATH_LENGTH = 200;

/** Methods that the liveness exemption applies to. Express serves HEAD through GET routes. */
const LIVENESS_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

/** The request members the origin secret check reads. */
export type OriginSecretRequest = Pick<
  Request,
  'method' | 'originalUrl' | 'headers' | 'id'
>;

/**
 * Express middleware that rejects requests which did not come through the trusted proxy
 * (see `ORIGIN_SECRET`). It runs when the check is on, for every path except the exact
 * liveness path, so the rejection is a problem document with the request id, and no
 * rate-limit counter or body parsing happens for it.
 *
 * The liveness path is exempt for GET and HEAD only, because platform probes poll it
 * without the secret. It never touches a dependency or a counter, so exempting it opens
 * nothing.
 */
@Injectable()
export class OriginSecretMiddleware {
  private readonly logger = new Logger(OriginSecretMiddleware.name);

  /** @param policy - Decides whether the check is on and whether a header matches. */
  constructor(private readonly policy: OriginSecretPolicy) {}

  /**
   * Passes the request on, or hands an `OriginSecretRejectedException` to `next`. Nest
   * passes errors from middleware to the global exception filter, which writes the problem
   * document. The header value is never logged.
   *
   * The response argument is not used, so it is typed `unknown`. Arrow function so it can
   * be passed to `app.use` without losing `this`.
   */
  readonly handle = (
    req: OriginSecretRequest,
    _res: unknown,
    next: NextFunction,
  ): void => {
    if (!this.policy.isEnabled() || this.isLivenessProbe(req)) {
      next();
      return;
    }
    if (this.policy.matches(req.headers[ORIGIN_SECRET_HEADER_KEY])) {
      next();
      return;
    }
    this.logRejection(req);
    next(new OriginSecretRejectedException());
  };

  /** Exact liveness path, for GET or HEAD only. */
  private isLivenessProbe(req: OriginSecretRequest): boolean {
    return (
      LIVENESS_METHODS.has(req.method) && this.pathOf(req) === HEALTH_LIVE_PATH
    );
  }

  /**
   * Logs a rejected request at WARN: it is a denied security decision. Only method, path
   * (no query string, cut to `MAX_LOGGED_PATH_LENGTH`) and the request id are written.
   */
  private logRejection(req: OriginSecretRequest): void {
    this.logger.warn({
      msg: 'request rejected without origin secret',
      method: req.method,
      path: this.pathOf(req).slice(0, MAX_LOGGED_PATH_LENGTH),
      requestId: req.id,
    });
  }

  /** The request path without the query string, so `?x=1` cannot change the match. */
  private pathOf(req: OriginSecretRequest): string {
    return req.originalUrl.split('?')[0];
  }
}
