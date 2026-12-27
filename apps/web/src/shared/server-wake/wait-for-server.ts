import { z } from 'zod';
import { api } from '@/shared/api';
import {
  HEALTH_LIVE_PATH,
  POLL_REQUEST_TIMEOUT_MS,
  POLL_RETRY_DELAY_MS,
  WAIT_LIMIT_MS,
} from './config';
import { ServerWaitTimeoutError } from './server-wait-timeout-error';
import { startSlowWait } from './slow-wait';

/** Mirrors `apps/api/src/health/dto` (`LivenessResponseDto`). Only this body counts as alive. */
const livenessSchema = z.object({ status: z.literal('ok') });

/**
 * Resolves once the API answers its liveness probe with `{ status: 'ok' }`. A sleeping host
 * (Render's free tier) answers HTML or 502/503/504 until it has woken up, so the wait keeps polling.
 *
 * Rejects with the caller's abort reason when `signal` aborts, with `ServerWaitTimeoutError` after
 * `WAIT_LIMIT_MS`, or with the network error when no answer arrives at all. It never resolves
 * without a live answer: the request that follows must not go to a sleeping server.
 *
 * With the build flag off it resolves at once, without a request.
 */
export async function waitForServer(signal?: AbortSignal): Promise<void> {
  // The check stays inline: the build replaces the flag with a literal here and drops the rest of
  // the function from the bundle when it is off. Only the exact value 'true' turns the wait on.
  if (import.meta.env.VITE_API_COLD_START !== 'true') {
    return;
  }
  if (signal?.aborted === true) {
    throw signal.reason;
  }

  const wait = new AbortController();
  const onCallerAbort = (): void => {
    wait.abort(signal?.reason);
  };
  signal?.addEventListener('abort', onCallerAbort, { once: true });
  const limit = setTimeout(() => {
    wait.abort(new ServerWaitTimeoutError());
  }, WAIT_LIMIT_MS);
  const slow = startSlowWait();

  try {
    await pollUntilAlive(wait.signal);
  } catch (error: unknown) {
    // The wait ended on purpose (caller or limit): that reason wins over the request's own error.
    throw wait.signal.aborted ? wait.signal.reason : error;
  } finally {
    clearTimeout(limit);
    signal?.removeEventListener('abort', onCallerAbort);
    slow.end();
  }
}

async function pollUntilAlive(waitSignal: AbortSignal): Promise<void> {
  for (;;) {
    if (await isAlive(waitSignal)) {
      return;
    }
    await sleep(POLL_RETRY_DELAY_MS, waitSignal);
  }
}

/**
 * One poll. Returns false when the API did not answer alive: a 502/503/504, a body that is not
 * `{ status: 'ok' }`, or a poll that ran out its own timeout. Throws for a network failure, and for
 * an ended wait. Failed polls are expected while the API wakes, so nothing is logged here.
 */
async function isAlive(waitSignal: AbortSignal): Promise<boolean> {
  const poll = new AbortController();
  const timer = setTimeout(() => {
    poll.abort();
  }, POLL_REQUEST_TIMEOUT_MS);
  const onWaitAbort = (): void => {
    poll.abort(waitSignal.reason);
  };
  waitSignal.addEventListener('abort', onWaitAbort, { once: true });
  try {
    // `validateStatus` lets every answer through as a response, so no status is mapped to an error
    // and logged by the client's interceptors.
    const res = await api.get(HEALTH_LIVE_PATH, {
      signal: poll.signal,
      validateStatus: () => true,
    });
    return res.status === 200 && livenessSchema.safeParse(res.data).success;
  } catch (error: unknown) {
    if (poll.signal.aborted && !waitSignal.aborted) {
      return false;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    waitSignal.removeEventListener('abort', onWaitAbort);
  }
}

/** Resolves after `ms`, or rejects at once with the abort reason when `signal` aborts first. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
