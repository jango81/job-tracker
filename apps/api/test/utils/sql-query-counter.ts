import type { DataSource } from 'typeorm';

/**
 * Counts the SQL statements one action sends to the real database. TypeORM's query runner
 * reports every statement to `DataSource.logger.logQuery`, so a spy on that method sees them
 * all without changing the logging configuration. The spy is restored when the action ends.
 */
export class SqlQueryCounter {
  /** @param dataSource - The data source of an initialized e2e app. */
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Runs the action and returns how many SQL statements it sent.
   *
   * @param action - The request or call to observe.
   * @returns The number of statements; compare counts, not the SQL text.
   */
  async count(action: () => Promise<unknown>): Promise<number> {
    const logQuery = vi.spyOn(this.dataSource.logger, 'logQuery');
    try {
      await action();
      return logQuery.mock.calls.length;
    } finally {
      logQuery.mockRestore();
    }
  }
}
