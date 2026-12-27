import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../../test/msw/server';
import {
  buildUser,
  meReturns,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import { buildAccessToken } from '../../../../test/access-token';
import { getAccessToken, isNetworkFailure, setAccessToken } from '@/shared/api';
import { loadSession } from './session.requests';

const LIVE_URL = '/api/v1/health/live';
const REFRESHED_TOKEN = buildAccessToken('refreshed-token');
const OLD_TOKEN = buildAccessToken('old-token');
const USER = buildUser();

/** The requests of one `loadSession` call, in the order they reached the server. */
let order: string[] = [];

function serveSession(): void {
  server.use(
    refreshSucceeds(REFRESHED_TOKEN, () => {
      order.push('refresh');
    }),
    meReturns(USER, () => {
      order.push('me');
    }),
  );
}

function serveHealth(...answers: Array<() => Response>): void {
  let index = 0;
  server.use(
    http.get(LIVE_URL, () => {
      order.push('health');
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      if (answer === undefined) {
        throw new Error('serveHealth needs at least one answer');
      }
      return answer();
    }),
  );
}

const live = (): Response => HttpResponse.json({ status: 'ok' });
const html = (): Response => HttpResponse.html('<!doctype html><html></html>');

beforeEach(() => {
  order = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setAccessToken(null);
});

describe('loadSession with the build flag off', () => {
  it('refreshes and loads the account without any health request', async () => {
    vi.stubEnv('VITE_API_COLD_START', 'false');
    serveSession();
    serveHealth(live);

    await expect(loadSession()).resolves.toEqual(USER);

    expect(order).toEqual(['refresh', 'me']);
  });
});

describe('loadSession with the build flag on', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_COLD_START', 'true');
  });

  it('checks the API is live before the refresh', async () => {
    serveSession();
    serveHealth(live);

    await expect(loadSession()).resolves.toEqual(USER);

    expect(order).toEqual(['health', 'refresh', 'me']);
    expect(getAccessToken()).toBe(REFRESHED_TOKEN);
  });

  it('does not check the API when a token is already in memory', async () => {
    setAccessToken(OLD_TOKEN);
    serveSession();
    serveHealth(live);

    await expect(loadSession()).resolves.toEqual(USER);

    expect(order).toEqual(['me']);
  });

  it('waits through a HTML answer of the waking host, then refreshes once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    serveSession();
    serveHealth(html, live);

    const pending = loadSession();
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(pending).resolves.toEqual(USER);
    expect(order).toEqual(['health', 'health', 'refresh', 'me']);
  });

  it('sends no refresh and no account request when the wait fails', async () => {
    serveSession();
    serveHealth(() => HttpResponse.error());

    const error = await loadSession().then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(isNetworkFailure(error)).toBe(true);
    expect(order).toEqual(['health']);
    expect(getAccessToken()).toBeNull();
  });
});
