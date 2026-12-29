import { getEventListeners } from 'node:events';
import { ClientDisconnectedError } from './client-disconnected.error.js';
import { DeadlineRunner } from './deadline-runner.js';

const TIME_LIMIT_MS = 10_000;
const never = () => new Promise<never>(() => undefined);

/** Neutral stand-in for the error a caller creates when the time limit passes. */
class TestTimeoutError extends Error {}

describe('DeadlineRunner.run', () => {
  const runner = new DeadlineRunner();
  let caller: AbortController;
  let timeoutError: TestTimeoutError;
  let createTimeoutError: () => Error;

  beforeEach(() => {
    vi.useFakeTimers();
    caller = new AbortController();
    timeoutError = new TestTimeoutError();
    createTimeoutError = vi.fn(() => timeoutError);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the value of the operation and leaves no timer or listener', async () => {
    const result = await runner.run(
      caller.signal,
      TIME_LIMIT_MS,
      createTimeoutError,
      () => Promise.resolve('value'),
    );

    expect(result).toBe('value');
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
  });

  it('does not call the timeout factory when the operation ends in time', async () => {
    await runner.run(
      caller.signal,
      TIME_LIMIT_MS,
      createTimeoutError,
      async () => 'done',
    );
    await vi.advanceTimersByTimeAsync(TIME_LIMIT_MS);

    expect(createTimeoutError).not.toHaveBeenCalled();
  });

  it('rethrows the error of the operation and leaves no timer or listener', async () => {
    const failure = new Error('operation failed');

    await expect(
      runner.run(caller.signal, TIME_LIMIT_MS, createTimeoutError, () =>
        Promise.reject(failure),
      ),
    ).rejects.toBe(failure);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
  });

  it('rejects with the created error when the time limit passes, even if the operation ignores the signal', async () => {
    const assertion = expect(
      runner.run(caller.signal, TIME_LIMIT_MS, createTimeoutError, never),
    ).rejects.toBe(timeoutError);

    await vi.advanceTimersByTimeAsync(TIME_LIMIT_MS);

    await assertion;
  });

  it('is still running one millisecond before the time limit', async () => {
    const settled = vi.fn();
    runner
      .run(caller.signal, TIME_LIMIT_MS, createTimeoutError, never)
      .then(settled, settled);

    await vi.advanceTimersByTimeAsync(TIME_LIMIT_MS - 1);

    expect(settled).not.toHaveBeenCalled();
    caller.abort();
  });

  it('aborts the signal of the operation with the created error when the time limit passes', async () => {
    let operationSignal: AbortSignal | undefined;
    const assertion = expect(
      runner.run(caller.signal, TIME_LIMIT_MS, createTimeoutError, (signal) => {
        operationSignal = signal;
        return never();
      }),
    ).rejects.toBe(timeoutError);

    await vi.advanceTimersByTimeAsync(TIME_LIMIT_MS);
    await assertion;

    expect(operationSignal?.aborted).toBe(true);
    expect(operationSignal?.reason).toBe(timeoutError);
  });

  it('rethrows the abort reason of the caller unchanged', async () => {
    const disconnect = new ClientDisconnectedError();
    const result = runner.run(
      caller.signal,
      TIME_LIMIT_MS,
      createTimeoutError,
      never,
    );

    caller.abort(disconnect);

    await expect(result).rejects.toBe(disconnect);
  });

  it('rejects at once with the caller reason, without starting the operation, when the caller had already aborted', async () => {
    const disconnect = new ClientDisconnectedError();
    const operation = vi.fn(never);
    caller.abort(disconnect);

    await expect(
      runner.run(caller.signal, TIME_LIMIT_MS, createTimeoutError, operation),
    ).rejects.toBe(disconnect);
    expect(operation).not.toHaveBeenCalled();
  });
});
