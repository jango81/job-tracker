import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HEALTH_LIVE_PATH, HEALTH_PATH } from '@/common/constants.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { OriginSecretRejectedException } from '@/exceptions/generic/origin-secret-rejected.exception.js';
import {
  OriginSecretMiddleware,
  type OriginSecretRequest,
} from './origin-secret.middleware.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

const ORIGIN_SECRET = 'origin-secret-for-unit-tests-0123456789';
const REQUEST_ID = 'req-origin-secret-test';

/** Builds the request members the middleware reads. */
function buildRequest(
  originalUrl: string,
  headers: Record<string, string | string[]> = {},
): OriginSecretRequest {
  return { method: 'GET', originalUrl, headers, id: REQUEST_ID };
}

/** Builds a middleware whose policy has the secret configured, or not. */
function buildMiddleware(enabled: boolean): OriginSecretMiddleware {
  const config = new ConfigService<EnvironmentVariables, true>({
    ORIGIN_SECRET: enabled ? ORIGIN_SECRET : undefined,
  });
  return new OriginSecretMiddleware(new OriginSecretPolicy(config));
}

describe('OriginSecretMiddleware', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes every request through when the check is off', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(false).handle(buildRequest(HEALTH_PATH), undefined, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('passes a request with the matching secret through', () => {
    const next = vi.fn<(error?: unknown) => void>();
    const request = buildRequest(HEALTH_PATH, {
      'x-origin-secret': ORIGIN_SECRET,
    });

    buildMiddleware(true).handle(request, undefined, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('passes the exact liveness path without a secret', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(
      buildRequest(HEALTH_LIVE_PATH),
      undefined,
      next,
    );

    expect(next).toHaveBeenCalledWith();
  });

  it('passes the liveness path with a query string without a secret', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(
      buildRequest(`${HEALTH_LIVE_PATH}?probe=1`),
      undefined,
      next,
    );

    expect(next).toHaveBeenCalledWith();
  });

  it('passes HEAD on the exact liveness path without a secret', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(
      { ...buildRequest(HEALTH_LIVE_PATH), method: 'HEAD' },
      undefined,
      next,
    );

    expect(next).toHaveBeenCalledWith();
  });

  it('rejects POST on the liveness path without a secret, because the exemption is for GET and HEAD', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(
      { ...buildRequest(HEALTH_LIVE_PATH), method: 'POST' },
      undefined,
      next,
    );

    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(
      OriginSecretRejectedException,
    );
  });

  it('cuts a rejected path to 200 characters in the log', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const longPath = '/api/v1/' + 'x'.repeat(500);
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(buildRequest(longPath), undefined, next);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ path: longPath.slice(0, 200) }),
    );
  });

  it('rejects a trailing-slash variant of the liveness path without a secret', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(
      buildRequest(`${HEALTH_LIVE_PATH}/`),
      undefined,
      next,
    );

    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(
      OriginSecretRejectedException,
    );
  });

  it('hands an OriginSecretRejectedException to next for a request without the secret', () => {
    const next = vi.fn<(error?: unknown) => void>();

    buildMiddleware(true).handle(buildRequest(HEALTH_PATH), undefined, next);

    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(
      OriginSecretRejectedException,
    );
  });

  it('hands the rejection to next for a repeated header array', () => {
    const next = vi.fn<(error?: unknown) => void>();
    const request = buildRequest(HEALTH_PATH, {
      'x-origin-secret': [ORIGIN_SECRET, ORIGIN_SECRET],
    });

    buildMiddleware(true).handle(request, undefined, next);

    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(
      OriginSecretRejectedException,
    );
  });

  it('logs the rejection without the header value or the query string', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const next = vi.fn<(error?: unknown) => void>();
    const request = buildRequest(`${HEALTH_PATH}?token=abc`, {
      'x-origin-secret': 'wrong-value-that-must-not-be-logged-0123456789',
    });

    buildMiddleware(true).handle(request, undefined, next);

    expect(warn).toHaveBeenCalledWith({
      msg: 'request rejected without origin secret',
      method: 'GET',
      path: HEALTH_PATH,
      requestId: REQUEST_ID,
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'wrong-value-that-must-not-be-logged',
    );
  });
});
