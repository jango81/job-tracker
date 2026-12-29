import type { RawNotes } from './raw-notes.interface.js';

/** The company, role and notes of the model's last answer, before any check. */
export interface RawAnswer {
  /** The model's company, or `null` when it gave none or a value of another type. */
  readonly company: string | null;

  /** The model's role, or `null` when it gave none or a value of another type. */
  readonly role: string | null;

  /** The model's notes. */
  readonly notes: RawNotes;
}
