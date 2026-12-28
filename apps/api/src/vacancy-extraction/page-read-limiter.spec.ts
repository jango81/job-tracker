import { ExtractionBusyException } from './exceptions/extraction-busy.exception.js';
import { PageReadLimiter } from './page-read-limiter.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';

/** A task that waits until the test settles it, and records that it started. */
class ManualTask {
  started = false;
  private settle!: (value: string) => void;
  private fail!: (error: Error) => void;
  readonly promise: Promise<string>;

  constructor() {
    this.promise = new Promise<string>((resolve, reject) => {
      this.settle = resolve;
      this.fail = reject;
    });
  }

  /** The task body to hand to the limiter. */
  run = async (): Promise<string> => {
    this.started = true;
    return this.promise;
  };

  finish(): void {
    this.settle('done');
  }

  break(): void {
    this.fail(new Error('page read failed'));
  }
}

/** Lets pending promise callbacks run. */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

const CONCURRENCY = VACANCY_EXTRACTION_LIMITS.pageReadConcurrency;
const QUEUE_LENGTH = VACANCY_EXTRACTION_LIMITS.pageReadQueueLength;

describe('PageReadLimiter', () => {
  let limiter: PageReadLimiter;

  beforeEach(() => {
    limiter = new PageReadLimiter();
  });

  it('runs at most four page reads at the same time and starts the fifth when a slot frees', async () => {
    const tasks = Array.from(
      { length: CONCURRENCY + 1 },
      () => new ManualTask(),
    );
    const signal = new AbortController().signal;
    const runs = tasks.map((task) => limiter.run(signal, task.run));

    await flush();
    expect(tasks.map((task) => task.started)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);

    tasks[0]?.finish();
    await flush();

    expect(tasks[CONCURRENCY]?.started).toBe(true);
    tasks.forEach((task) => task.finish());
    await Promise.all(runs);
  });

  it('refuses at once with ExtractionBusyException when the queue is full', async () => {
    const signal = new AbortController().signal;
    const running = Array.from({ length: CONCURRENCY }, () => new ManualTask());
    const queued = Array.from({ length: QUEUE_LENGTH }, () => new ManualTask());
    const settled = [...running, ...queued].map((task) =>
      limiter.run(signal, task.run),
    );
    await flush();

    await expect(
      limiter.run(signal, () => Promise.resolve('late')),
    ).rejects.toBeInstanceOf(ExtractionBusyException);

    [...running, ...queued].forEach((task) => task.finish());
    await Promise.all(settled);
  });

  it('leaves the queue when the waiting request aborts, so the aborted read never starts', async () => {
    const running = Array.from({ length: CONCURRENCY }, () => new ManualTask());
    const runs = running.map((task) =>
      limiter.run(new AbortController().signal, task.run),
    );
    const waiting = new AbortController();
    const abandoned = new ManualTask();
    const abandonedRun = limiter.run(waiting.signal, abandoned.run);
    const next = new ManualTask();
    const nextRun = limiter.run(new AbortController().signal, next.run);
    await flush();

    waiting.abort(new Error('client left'));
    await expect(abandonedRun).rejects.toThrow('client left');
    running[0]?.finish();
    await flush();

    expect(abandoned.started).toBe(false);
    expect(next.started).toBe(true);
    [...running.slice(1), next].forEach((task) => task.finish());
    await Promise.all([...runs, nextRun]);
  });

  it('frees the slot when a page read fails, so the next read can run', async () => {
    const failing = new ManualTask();
    const failedRun = limiter.run(new AbortController().signal, failing.run);
    failing.break();
    await expect(failedRun).rejects.toThrow('page read failed');

    const next = new ManualTask();
    const nextRun = limiter.run(new AbortController().signal, next.run);
    await flush();

    expect(next.started).toBe(true);
    next.finish();
    await nextRun;
  });

  it('gives the task the signal of the request', async () => {
    const controller = new AbortController();
    let received: AbortSignal | undefined;

    await limiter.run(controller.signal, async (signal) => {
      received = signal;
      return 'ok';
    });

    expect(received).toBe(controller.signal);
  });
});
