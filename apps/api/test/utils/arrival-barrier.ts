/**
 * Holds every caller of `arrive()` until a fixed number of parties have arrived, then
 * releases them all at once. E2E tests use it to force concurrent requests to reach
 * the same point before any of them continues, so a race is exercised every run
 * instead of depending on scheduling luck.
 */
export class ArrivalBarrier {
  private arrived = 0;
  private readonly released: Promise<void>;
  private release!: () => void;

  /**
   * @param parties - How many callers must arrive before all are released.
   */
  constructor(private readonly parties: number) {
    this.released = new Promise<void>((resolve) => {
      this.release = resolve;
    });
  }

  /**
   * Registers one arrival and waits until all parties have arrived.
   *
   * @returns A promise that resolves once `parties` callers have called `arrive()`.
   */
  async arrive(): Promise<void> {
    this.arrived += 1;
    if (this.arrived >= this.parties) {
      this.release();
    }
    await this.released;
  }
}
