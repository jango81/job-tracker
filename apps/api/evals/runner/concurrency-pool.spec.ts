import { ConcurrencyPool } from './concurrency-pool.js';

/** Number of tasks in each test run, more than the limit so the pool has to reuse its workers. */
const ITEM_COUNT = 10;

/** Concurrency limit of the tests. */
const LIMIT = 3;

/** Waits for `count` turns of the microtask queue. No timer, so the tests stay fast and repeatable. */
async function yieldTurns(count: number): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) {
    await Promise.resolve();
  }
}

describe('ConcurrencyPool.map', () => {
  it('returns the results in input order when the tasks finish in another order', async () => {
    const pool = new ConcurrencyPool(LIMIT);
    const finished: number[] = [];

    const items = [
      { index: 0, turns: 3 },
      { index: 1, turns: 1 },
      { index: 2, turns: 2 },
    ];

    const results = await pool.map(items, async ({ index, turns }) => {
      await yieldTurns(turns);
      finished.push(index);
      return turns * 10;
    });

    expect(finished).toEqual([1, 2, 0]);
    expect(results).toEqual([30, 10, 20]);
  });

  it('never has more tasks in flight than the limit', async () => {
    const pool = new ConcurrencyPool(LIMIT);
    const items = Array.from({ length: ITEM_COUNT }, (_, index) => index);
    let inFlight = 0;
    let peak = 0;

    await pool.map(items, async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await yieldTurns(2);
      inFlight -= 1;
    });

    expect(peak).toBe(LIMIT);
  });

  it('resolves to an empty list without running the task for an empty list', async () => {
    const pool = new ConcurrencyPool(LIMIT);
    const task = vi.fn(async (item: number) => item);

    const results = await pool.map([], task);

    expect(results).toEqual([]);
    expect(task).not.toHaveBeenCalled();
  });
});
