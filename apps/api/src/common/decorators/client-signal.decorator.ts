import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import { ClientDisconnectSignal } from '../cancellation/client-disconnect-signal.js';

/**
 * Injects an `AbortSignal` that aborts when the client disconnects before the response
 * is complete. The handler passes it on to the work it starts.
 */
export const ClientSignal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AbortSignal =>
    new ClientDisconnectSignal(context.switchToHttp().getResponse<Response>())
      .signal,
);
