import type { VacancyFacts } from './vacancy-facts.interface.js';

/**
 * The facts of one vacancy after cleaning: one line per value, no markup or links, and no more
 * raw text than the reader keeps.
 */
export interface CleanedFacts {
  /** The cleaned facts. Values are not yet cut to their notes limits. */
  readonly facts: VacancyFacts;

  /**
   * True when raw text or raw items were dropped before cleaning, or a value was dropped because
   * it did not settle.
   */
  readonly shortened: boolean;
}
