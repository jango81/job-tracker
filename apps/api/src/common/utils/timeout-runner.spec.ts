import { TimeoutRunner } from './timeout-runner.js';

describe('TimeoutRunner.run', () => {
  const runner = new TimeoutRunner();

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the value when the operation settles in time', async () => {
    const operation = new Promise<string>((resolve) =>
      setTimeout(() => resolve('done'), 50),
    );

    const result = runner.run(operation, 100);
    await vi.advanceTimersByTimeAsync(50);

    await expect(result).resolves.toBe('done');
  });

  it('rejects with the timeout error when the limit is reached first', async () => {
    const operation = new Promise<string>(() => undefined);

    const result = runner.run(operation, 100);
    const assertion = expect(result).rejects.toThrow(
      TimeoutRunner.TIMEOUT_MESSAGE,
    );
    await vi.advanceTimersByTimeAsync(100);

    await assertion;
  });

  it('rejects with the original error when the operation fails in time', async () => {
    const failure = new Error('query failed');

    await expect(runner.run(Promise.reject(failure), 100)).rejects.toBe(
      failure,
    );
  });

  it('clears the timer after the operation resolves', async () => {
    await runner.run(Promise.resolve('ok'), 100);

    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timer after the operation rejects', async () => {
    await expect(
      runner.run(Promise.reject(new Error('x')), 100),
    ).rejects.toThrow('x');

    expect(vi.getTimerCount()).toBe(0);
  });
});
