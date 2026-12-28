import { getEventListeners } from 'node:events';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from './page.constants.js';
import { PageDeadline } from './page-deadline.js';

const DEADLINE_MS = 10_000;
const never = () => new Promise<never>(() => undefined);

describe('PageDeadline.run', () => {
  const deadline = new PageDeadline(DEFAULT_PAGE_LOADER_OPTIONS);
  let caller: AbortController;

  beforeEach(() => {
    vi.useFakeTimers();
    caller = new AbortController();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the value of the operation and leaves no timer or listener', async () => {
    const result = await deadline.run(caller.signal, () =>
      Promise.resolve('page'),
    );

    expect(result).toBe('page');
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
  });

  it('rethrows the error of the operation and leaves no timer or listener', async () => {
    const failure = new Error('operation failed');

    await expect(
      deadline.run(caller.signal, () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
  });

  it('fails with a timeout when the operation ignores the signal', async () => {
    const assertion = expect(
      deadline.run(caller.signal, never),
    ).rejects.toEqual(new PageLoadError(PageFailureReason.TIMEOUT));

    await vi.advanceTimersByTimeAsync(DEADLINE_MS);

    await assertion;
  });

  it('is still running just before the limit', async () => {
    const settled = vi.fn();
    deadline.run(caller.signal, never).then(settled, settled);

    await vi.advanceTimersByTimeAsync(DEADLINE_MS - 1);

    expect(settled).not.toHaveBeenCalled();
    caller.abort();
  });

  it('aborts the signal of the operation with the timeout error', async () => {
    let operationSignal: AbortSignal | undefined;
    const assertion = expect(
      deadline.run(caller.signal, (signal) => {
        operationSignal = signal;
        return never();
      }),
    ).rejects.toThrow(PageLoadError);

    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    await assertion;

    expect(operationSignal?.reason).toEqual(
      new PageLoadError(PageFailureReason.TIMEOUT),
    );
  });

  it('rethrows the abort reason of the caller unchanged', async () => {
    const reason = new Error('client disconnected');
    const result = deadline.run(caller.signal, never);

    caller.abort(reason);

    await expect(result).rejects.toBe(reason);
  });

  it('does not start the operation when the caller has already aborted', async () => {
    const reason = new Error('client disconnected');
    const operation = vi.fn(never);
    caller.abort(reason);

    await expect(deadline.run(caller.signal, operation)).rejects.toBe(reason);
    expect(operation).not.toHaveBeenCalled();
  });
});
