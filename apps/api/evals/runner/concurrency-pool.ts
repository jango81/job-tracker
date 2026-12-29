/** Runs a task over a list with at most `limit` tasks in flight. */
export class ConcurrencyPool {
  /** @param limit - Largest number of tasks in flight at the same time (at least 1). */
  constructor(private readonly limit: number) {}

  /**
   * @param items - Inputs, processed in order.
   * @param task - Work for one input.
   * @returns The results, in the order of `items`.
   */
  async map<T, R>(
    items: readonly T[],
    task: (item: T) => Promise<R>,
  ): Promise<R[]> {
    const results: R[] = [];
    let next = 0;
    // Each worker takes the next index until the list is done; results keep the index order.
    const worker = async (): Promise<void> => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await task(items[index]);
      }
    };
    const workers = Array.from(
      { length: Math.min(Math.max(this.limit, 1), items.length) },
      () => worker(),
    );
    await Promise.all(workers);
    return results;
  }
}
