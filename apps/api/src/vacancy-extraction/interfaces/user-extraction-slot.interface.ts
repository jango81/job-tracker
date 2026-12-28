/** A claim on one user's extraction slot. Releasing it again does nothing. */
export interface UserExtractionSlot {
  /** Frees the slot; safe to call more than once. */
  release(): void;
}
