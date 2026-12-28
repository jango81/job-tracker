import { ClientDisconnectedError } from '@/common/cancellation/client-disconnected.error.js';
import { ExtractionDeadline } from './extraction-deadline.js';
import { ExtractionTimeoutError } from './exceptions/extraction-timeout.error.js';

const TOTAL_TIMEOUT_MS = 35_000;

describe('ExtractionDeadline', () => {
  let deadline: ExtractionDeadline;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    deadline = new ExtractionDeadline();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the value when the operation finishes within the time limit', async () => {
    const result = deadline.run(
      new AbortController().signal,
      async () => 'done',
    );

    await expect(result).resolves.toBe('done');
  });

  it('rejects with ExtractionTimeoutError and aborts the operation when the time limit passes', async () => {
    let operationSignal: AbortSignal | undefined;
    const result = deadline.run(new AbortController().signal, (signal) => {
      operationSignal = signal;
      return new Promise<never>(() => undefined);
    });
    const assertion = expect(result).rejects.toBeInstanceOf(
      ExtractionTimeoutError,
    );

    await vi.advanceTimersByTimeAsync(TOTAL_TIMEOUT_MS);

    await assertion;
    expect(operationSignal?.aborted).toBe(true);
  });

  it('rejects with the caller abort reason, unchanged, when the caller aborts first', async () => {
    const caller = new AbortController();
    const disconnect = new ClientDisconnectedError();
    const result = deadline.run(
      caller.signal,
      () => new Promise<never>(() => undefined),
    );

    caller.abort(disconnect);

    await expect(result).rejects.toBe(disconnect);
  });

  it('rejects at once when the caller had already aborted', async () => {
    const caller = new AbortController();
    const disconnect = new ClientDisconnectedError();
    caller.abort(disconnect);

    await expect(deadline.run(caller.signal, async () => 'never')).rejects.toBe(
      disconnect,
    );
  });
});
