import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/msw/server';
import { isNetworkFailure } from '@/shared/api';
import {
  POLL_REQUEST_TIMEOUT_MS,
  POLL_RETRY_DELAY_MS,
  SLOW_WAIT_AFTER_MS,
  WAIT_LIMIT_MS,
} from './config';
import { waitForServer } from './wait-for-server';
import { ServerWaitTimeoutError } from './server-wait-timeout-error';
import { serverWakeStore } from './slow-wait';

const LIVE_URL = '/api/v1/health/live';

type Answer = () => Response | Promise<Response>;

const liveOk: Answer = () => HttpResponse.json({ status: 'ok' });
const html: Answer = () =>
  HttpResponse.html('<!doctype html><html><body>Waking up</body></html>');
const status =
  (code: number): Answer =>
  () =>
    HttpResponse.text('upstream error', { status: code });
const hang: Answer = () => new Promise<Response>(() => {});
const networkError: Answer = () => HttpResponse.error();

/** Answers the probe with each answer in turn; the last one repeats. Counts every request. */
let requests = 0;
function probeAnswers(...answers: Answer[]): void {
  requests = 0;
  server.use(
    http.get(LIVE_URL, () => {
      const answer = answers[Math.min(requests, answers.length - 1)];
      requests += 1;
      if (answer === undefined) {
        throw new Error('probeAnswers needs at least one answer');
      }
      return answer();
    }),
  );
}

type Outcome = { ok: true } | { ok: false; error: unknown };

/** Turns the wait into a promise that never rejects, so a test can inspect the outcome later. */
function settle(promise: Promise<void>): Promise<Outcome> {
  return promise.then(
    (): Outcome => ({ ok: true }),
    (error: unknown): Outcome => ({ ok: false, error }),
  );
}

/** Lets pending requests and promise callbacks run, with fake timers, until `done` holds. */
async function flushUntil(done: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !done(); i += 1) {
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(done()).toBe(true);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubEnv('VITE_API_COLD_START', 'true');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('waitForServer with the build flag off', () => {
  it('sends no request and resolves at once', async () => {
    vi.stubEnv('VITE_API_COLD_START', 'false');
    probeAnswers(status(503));

    await waitForServer();
    await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS * 10);

    expect(requests).toBe(0);
  });

  it.each(['TRUE', '1', 'yes', ''])(
    'stays off for the value %j, which is not exactly "true"',
    async (value) => {
      vi.stubEnv('VITE_API_COLD_START', value);
      probeAnswers(status(503));

      await waitForServer();

      expect(requests).toBe(0);
      expect(serverWakeStore.getSnapshot()).toBe(false);
    },
  );

  it('does not turn the slow state on, however long the call takes', async () => {
    vi.stubEnv('VITE_API_COLD_START', 'false');

    await waitForServer();
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS * 2);

    expect(serverWakeStore.getSnapshot()).toBe(false);
  });
});

describe('waitForServer with the build flag on', () => {
  it('resolves at once when the API is live', async () => {
    probeAnswers(liveOk);

    await expect(settle(waitForServer())).resolves.toEqual({ ok: true });

    expect(requests).toBe(1);
  });

  it('keeps polling while the host answers HTML with 200, then resolves on the live body', async () => {
    probeAnswers(html, liveOk);

    const outcome = settle(waitForServer());
    await flushUntil(() => requests === 1);
    await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS);

    await expect(outcome).resolves.toEqual({ ok: true });
    expect(requests).toBe(2);
  });

  it.each([502, 503, 504])(
    'polls again after a %i answer, then resolves',
    async (code) => {
      probeAnswers(status(code), liveOk);

      const outcome = settle(waitForServer());
      await flushUntil(() => requests === 1);
      await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS);

      await expect(outcome).resolves.toEqual({ ok: true });
      expect(requests).toBe(2);
    },
  );

  it('polls again when a 200 body is not the liveness answer', async () => {
    probeAnswers(() => HttpResponse.json({ status: 'starting' }), liveOk);

    const outcome = settle(waitForServer());
    await flushUntil(() => requests === 1);
    await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS);

    await expect(outcome).resolves.toEqual({ ok: true });
    expect(requests).toBe(2);
  });

  it('starts a new poll when one poll runs out its own timeout', async () => {
    probeAnswers(hang, liveOk);

    const outcome = settle(waitForServer());
    await flushUntil(() => requests === 1);
    await vi.advanceTimersByTimeAsync(POLL_REQUEST_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS);

    await expect(outcome).resolves.toEqual({ ok: true });
    expect(requests).toBe(2);
  });

  it('rejects at once on a network failure, without another poll', async () => {
    probeAnswers(networkError, liveOk);

    const outcome = settle(waitForServer());
    await flushUntil(() => requests === 1);

    const result = await outcome;
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected the wait to fail');
    }
    expect(isNetworkFailure(result.error)).toBe(true);
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);
    expect(requests).toBe(1);
  });

  it('rejects with ServerWaitTimeoutError at the 90 s limit when every poll answers 503', async () => {
    probeAnswers(status(503));

    const outcome = settle(waitForServer());
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);

    const result = await outcome;
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected the wait to fail');
    }
    expect(result.error).toBeInstanceOf(ServerWaitTimeoutError);

    const requestsAtLimit = requests;
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);
    expect(requests).toBe(requestsAtLimit);
  });

  it('aborts the poll in flight at the 90 s limit and rejects with ServerWaitTimeoutError', async () => {
    // Polls start at 0, 3, 16, 29, 42, 55, 68 and 81 s. The last one hangs past the limit.
    probeAnswers(status(503), hang);
    let settled = false;
    const outcome = settle(waitForServer()).then((value) => {
      settled = true;
      return value;
    });

    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS - 1);
    expect(settled).toBe(false);
    expect(requests).toBe(8);

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    const result = await outcome;
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected the wait to fail');
    }
    expect(result.error).toBeInstanceOf(ServerWaitTimeoutError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops at once when the caller aborts during the pause, with no later poll', async () => {
    probeAnswers(status(503), liveOk);
    const controller = new AbortController();

    const outcome = settle(waitForServer(controller.signal));
    await flushUntil(() => requests === 1);
    controller.abort();

    const result = await outcome;
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected the wait to fail');
    }
    expect(result.error).toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);
    expect(requests).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops at once when the caller aborts during a poll', async () => {
    probeAnswers(hang, liveOk);
    const controller = new AbortController();

    const outcome = settle(waitForServer(controller.signal));
    await flushUntil(() => requests === 1);
    controller.abort();

    const result = await outcome;
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected the wait to fail');
    }
    expect(result.error).toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);
    expect(requests).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects at once, without a request, when the signal is already aborted', async () => {
    probeAnswers(liveOk);
    const controller = new AbortController();
    controller.abort();

    const outcome = await settle(waitForServer(controller.signal));

    expect(outcome.ok).toBe(false);
    expect(requests).toBe(0);
  });

  it('lets concurrent callers poll independently', async () => {
    // Two requests at 0 s (one 503, one live), then the caller that got the 503 polls again at 3 s.
    probeAnswers(status(503), liveOk);

    const first = settle(waitForServer());
    const second = settle(waitForServer());
    await vi.advanceTimersByTimeAsync(POLL_RETRY_DELAY_MS);

    await expect(first).resolves.toEqual({ ok: true });
    await expect(second).resolves.toEqual({ ok: true });
    expect(requests).toBe(3);
  });
});

describe('serverWakeStore', () => {
  it('turns on once a wait has run for 3 s and turns off when that wait is aborted', async () => {
    probeAnswers(status(503));
    const controller = new AbortController();

    const outcome = settle(waitForServer(controller.signal));
    await flushUntil(() => requests === 1);
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS - 1);
    expect(serverWakeStore.getSnapshot()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(serverWakeStore.getSnapshot()).toBe(true);

    controller.abort();
    await outcome;
    expect(serverWakeStore.getSnapshot()).toBe(false);
  });

  it('stays off for a wait that ends before 3 s', async () => {
    probeAnswers(liveOk);
    const listener = vi.fn();
    const unsubscribe = serverWakeStore.subscribe(listener);

    await waitForServer();

    expect(serverWakeStore.getSnapshot()).toBe(false);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('turns off after a slow wait ends with a live answer', async () => {
    // The second poll hangs, so the wait is still running when the slow state is checked.
    probeAnswers(html, hang, liveOk);

    const outcome = settle(waitForServer());
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS);
    expect(serverWakeStore.getSnapshot()).toBe(true);

    await vi.advanceTimersByTimeAsync(
      POLL_REQUEST_TIMEOUT_MS + POLL_RETRY_DELAY_MS,
    );
    await expect(outcome).resolves.toEqual({ ok: true });
    expect(serverWakeStore.getSnapshot()).toBe(false);
  });

  it('turns off after a slow wait ends with a network failure', async () => {
    probeAnswers(html, hang, networkError);

    const outcome = settle(waitForServer());
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS);
    expect(serverWakeStore.getSnapshot()).toBe(true);

    await vi.advanceTimersByTimeAsync(
      POLL_REQUEST_TIMEOUT_MS + POLL_RETRY_DELAY_MS,
    );
    const result = await outcome;
    expect(result.ok).toBe(false);
    expect(serverWakeStore.getSnapshot()).toBe(false);
  });

  it('turns off after a slow wait reaches the 90 s limit', async () => {
    probeAnswers(status(503));

    const outcome = settle(waitForServer());
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);

    await outcome;
    expect(serverWakeStore.getSnapshot()).toBe(false);
  });

  it('stays on while any overlapping slow wait runs, and turns off when the last one ends', async () => {
    probeAnswers(status(503));
    const first = new AbortController();
    const second = new AbortController();

    const firstOutcome = settle(waitForServer(first.signal));
    const secondOutcome = settle(waitForServer(second.signal));
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS);
    expect(serverWakeStore.getSnapshot()).toBe(true);

    first.abort();
    await firstOutcome;
    expect(serverWakeStore.getSnapshot()).toBe(true);

    second.abort();
    await secondOutcome;
    expect(serverWakeStore.getSnapshot()).toBe(false);
  });

  it('notifies subscribers when the state turns on and off', async () => {
    probeAnswers(status(503));
    const controller = new AbortController();
    const listener = vi.fn();
    const unsubscribe = serverWakeStore.subscribe(listener);

    const outcome = settle(waitForServer(controller.signal));
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS);
    expect(listener).toHaveBeenCalledTimes(1);

    controller.abort();
    await outcome;
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
