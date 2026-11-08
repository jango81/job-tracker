import type { ApplicationStatus } from '@/applications/enums/application-status.enum.js';

/** Where a card sits on the board: its column and its zero-based position in it. */
export interface CardPlacement {
  /** The column of the card. */
  readonly status: ApplicationStatus;
  /** Zero-based position of the card in its column. */
  readonly boardOrder: number;
}
