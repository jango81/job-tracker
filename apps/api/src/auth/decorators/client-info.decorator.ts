import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ClientIpNormalizer } from '@/common/utils/client-ip.normalizer.js';
import type { ClientInfo } from '../interfaces/client-info.interface.js';

/** Stateless; one instance serves every request. */
const CLIENT_IP_NORMALIZER = new ClientIpNormalizer();

/**
 * Injects the user agent and IP address of the request, stored with a new session.
 *
 * The IP is `request.ip`. Without `ORIGIN_SECRET` that is the socket address, and
 * `X-Forwarded-For` is ignored. With `ORIGIN_SECRET` set, trust proxy is on and
 * `request.ip` is the leftmost `X-Forwarded-For` entry, which is trusted only because the
 * origin secret check already rejected every request that did not come through the proxy
 * (see `configureApp`). Only a plain IP address is stored: anything else, including an
 * IPv6 address with a zone id (`%`), is stored as `undefined`, so a malformed header can
 * never make the session insert fail (see `ClientIpNormalizer`).
 */
export const Client = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ClientInfo => {
    const request = context.switchToHttp().getRequest<Request>();
    return {
      userAgent: request.headers['user-agent'],
      ip: CLIENT_IP_NORMALIZER.normalize(request.ip),
    };
  },
);
