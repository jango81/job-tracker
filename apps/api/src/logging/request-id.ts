import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { REQUEST_ID_HEADER } from '../common/constants.js';

/**
 * Accepted shape of a caller-supplied request id. Restricting the charset and length
 * keeps attacker-controlled values from injecting fake lines or bloating logs.
 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Picks the request id for an incoming request.
 *
 * @param header - Raw `X-Request-Id` header value; for repeated headers only the first value is used.
 * @returns The caller's id when it is safe to reuse, otherwise a new UUID.
 */
export function resolveRequestId(
  header: string | string[] | undefined,
): string {
  const candidate = Array.isArray(header) ? header[0] : header;
  if (candidate !== undefined && REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

/**
 * Express middleware that assigns `req.id` and echoes it in the `X-Request-Id`
 * response header. It is registered first, so every later middleware, the logger
 * and the error handling see the same id.
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const id = resolveRequestId(req.headers[REQUEST_ID_HEADER.toLowerCase()]);
  req.id = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}
