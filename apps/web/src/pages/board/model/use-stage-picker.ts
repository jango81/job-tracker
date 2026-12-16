import { useCallback, useState } from 'react';
import type { ApplicationStatus, Board } from '@/entities/application';
import { findCard } from './find-card';

/** The card a stage picker is open for, as read from the board. */
export interface PickedCard {
  id: string;
  company: string;
  status: ApplicationStatus;
}

export interface StagePicker {
  /** The card whose picker is open, or `null` while it is closed. */
  picked: PickedCard | null;
  open: (id: string) => void;
  close: () => void;
}

/**
 * The state of the stage picker of the board. It keeps only the id of the card: the card and its
 * stage are read from the full board on every render, so a move or a refetch cannot leave a stale
 * stage in the picker. When the card leaves the board, the picker closes, and it stays closed when
 * the card comes back.
 */
export function useStagePicker(board: Board | undefined): StagePicker {
  const [cardId, setCardId] = useState<string | null>(null);
  const found =
    board !== undefined && cardId !== null
      ? findCard(board.columns, cardId)
      : null;
  // Set during render, so no frame shows the picker of a card that is gone.
  if (cardId !== null && board !== undefined && found === null) {
    setCardId(null);
  }

  const open = useCallback((id: string) => setCardId(id), []);
  const close = useCallback(() => setCardId(null), []);

  return {
    picked:
      found === null
        ? null
        : {
            id: found.card.id,
            company: found.card.company,
            status: found.status,
          },
    open,
    close,
  };
}
