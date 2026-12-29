/**
 * Result of building the notes text from the facts of one vacancy.
 */
export interface ComposedNotes {
  /** Notes text of at most 1,500 characters, or `null` when no fact is left. */
  readonly notes: string | null;

  /**
   * True when a value was cut to its limit, items over the item limit were dropped, or items
   * were removed to fit the length. False for repeated items, which are dropped silently.
   */
  readonly shortened: boolean;
}
