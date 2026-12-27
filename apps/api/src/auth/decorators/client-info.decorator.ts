import { isIP } from 'node:net';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { ClientInfo } from '../interfaces/client-info.interface.js';

/**
 * Injects the user agent and IP address of the request, stored with a new session.
 *
 * The IP is `request.ip`. Without `ORIGIN_SECRET` that is the socket address, and
 * `X-Forwarded-For` is ignored. With `ORIGIN_SECRET` set, trust proxy is on and
 * `request.ip` is the leftmost `X-Forwarded-For` entry, which is trusted only because the
 * origin secret check already rejected every request that did not come through the proxy
 * (see `configureApp`). A value that is not an IP address is stored as `undefined`, so a
 * malformed header can never make the session insert fail.
 */
export const Client = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ClientInfo => {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip;
    return {
      userAgent: request.headers['user-agent'],
      ip: ip !== undefined && isIP(ip) !== 0 ? ip : undefined,
    };
  },
);
