import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ApplicationStatus, Board } from '@/entities/application';
import { getMoveToStageEnd } from './card-move';
import { findCard } from './find-card';
import { movedToStageText } from './move-announcements';
import type { MoveApplicationVariables } from './use-move-application';

/** The card a stage picker is open for, as read from the board. */
export interface PickedCard {
  id: string;
  company: string;
  status: ApplicationStatus;
}

export interface StagePicker {
  /** The card whose picker is open, or `null` while it is closed. */
  picked: PickedCard | null;
  /** The text of the last move from the picker, for the live region. Cleared when a picker opens. */
  announcement: string;
  /** The selected stage tab on mobile, so the focus can return to it. */
  selectedTabRef: RefObject<HTMLButtonElement | null>;
  open: (id: string) => void;
  close: () => void;
  /** Moves the picked card to the end of `status`; a choice of its own stage only closes the picker. */
  choose: (status: ApplicationStatus) => void;
  /** The `onCloseAutoFocus` of the picker: the focus goes back to the card, the tab or the heading. */
  returnFocus: (event: Event) => void;
}

/** The card id of a Move button, or `null` for any other element. */
function moveButtonCardId(target: EventTarget | null): string | null {
  if (!(target instanceof HTMLButtonElement)) return null;
  return (
    target.closest('li[data-card-id]')?.getAttribute('data-card-id') ?? null
  );
}

/**
 * The stage picker of the board and the focus that goes with it. The picker keeps only the id of
 * its card: the card and its stage are read from the full board on every render, so a move or a
 * refetch cannot leave a stale stage in it. When the card leaves the board, the picker closes, and
 * it stays closed when the card comes back.
 *
 * Focus rule, for the picker and for a card that changes column: the card whose Move button has the
 * focus is remembered. When a board change takes that button away and the focus is lost (body), the
 * focus goes to the same card's Move button in its new place, else to the selected tab, else to the
 * heading. A focus the user moved elsewhere stays. The memory is cleared by any focus elsewhere and
 * by any Tab key, so a button the user left is never remembered. Nothing relies on a blur event,
 * because browsers differ on whether a removed element fires one.
 *
 * Any pointer press clears the memory, even one that leaves the focus where it is (a swipe on touch,
 * for example). This is accepted: a card that loses its Move button while the focus is already lost
 * after such a press is not restored, and the focus stays where the user put it.
 */
export function useStagePicker(
  board: Board | undefined,
  move: (variables: MoveApplicationVariables) => void,
  headingRef: RefObject<HTMLElement | null>,
): StagePicker {
  const [cardId, setCardId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const selectedTabRef = useRef<HTMLButtonElement | null>(null);
  // The card whose picker was opened last: its Move button gets the focus back when the picker closes.
  const pickerCardRef = useRef<string | null>(null);
  // The card whose Move button last had the focus. It is kept while the focus is lost.
  const focusedCardRef = useRef<string | null>(null);

  const found =
    board !== undefined && cardId !== null
      ? findCard(board.columns, cardId)
      : null;
  // Set during render, so no frame shows the picker of a card that is gone.
  if (cardId !== null && board !== undefined && found === null) {
    setCardId(null);
  }

  const focusCardOrFallback = useCallback(
    (id: string | null) => {
      const moveButton =
        id === null
          ? null
          : document.querySelector<HTMLButtonElement>(
              `li[data-card-id="${id}"] button`,
            );
      (moveButton ?? selectedTabRef.current ?? headingRef.current)?.focus();
    },
    [headingRef],
  );

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      focusedCardRef.current = moveButtonCardId(event.target);
    };
    const forget = () => {
      focusedCardRef.current = null;
    };
    const forgetOnTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') forget();
    };
    document.addEventListener('focusin', remember);
    document.addEventListener('pointerdown', forget, true);
    document.addEventListener('keydown', forgetOnTab, true);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('pointerdown', forget, true);
      document.removeEventListener('keydown', forgetOnTab, true);
    };
  }, []);

  // After every render of the owner, not only after a board change: the Move button also goes away
  // when the layout crosses 768px, or when a filter or a new time hides its card. It returns at once
  // when nothing is remembered. A dialog holds the focus while it is open, so this does not run then.
  useEffect(() => {
    const remembered = focusedCardRef.current;
    if (remembered === null) return;
    // Only when the focus was lost with the old place of the card. A focus the user moved stays.
    const active = document.activeElement;
    if (active === null || active === document.body) {
      focusCardOrFallback(remembered);
    }
  });

  const open = useCallback((id: string) => {
    pickerCardRef.current = id;
    setAnnouncement('');
    setCardId(id);
  }, []);
  const close = useCallback(() => setCardId(null), []);

  const returnFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      focusCardOrFallback(pickerCardRef.current);
    },
    [focusCardOrFallback],
  );

  function choose(status: ApplicationStatus) {
    if (found === null || board === undefined) return;
    const place = getMoveToStageEnd(board, found.card.id, status);
    close();
    // The current stage is disabled in the picker, so this only guards a stale choice.
    if (place === null) return;
    setAnnouncement(movedToStageText(found.card.company, status));
    move({
      id: found.card.id,
      company: found.card.company,
      ...place,
    });
  }

  return {
    picked:
      found === null
        ? null
        : {
            id: found.card.id,
            company: found.card.company,
            status: found.status,
          },
    announcement,
    selectedTabRef,
    open,
    close,
    choose,
    returnFocus,
  };
}
