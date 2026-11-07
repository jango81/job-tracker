import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { ClientInfo } from '../interfaces/client-info.interface.js';

/**
 * Injects the user agent and IP address of the request, stored with a new session.
 * The IP is the socket address: no proxy is trusted yet (see `TRUST_PROXY` follow-up).
 */
export const Client = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ClientInfo => {
    const request = context.switchToHttp().getRequest<Request>();
    return { userAgent: request.headers['user-agent'], ip: request.ip };
  },
);
