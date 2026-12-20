import type { Announcements } from '@dnd-kit/core';
import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import { type DropTarget, getDropTarget, toStageCardIds } from './drop-target';

/** One stage with the visible cards in it, in board order. */
export interface AnnouncementStage {
  status: ApplicationStatus;
  cards: readonly Pick<BoardCard, 'id' | 'company'>[];
}

function slotText(target: DropTarget): string {
  return `${APPLICATION_STATUS_LABELS[target.status]}, position ${target.index + 1} of ${target.total}.`;
}

/** Also used when the card is back over its own slot, so the text never says "is over" for it. */
function pickedUpText(company: string, source: DropTarget): string {
  return `Picked up ${company}. ${slotText(source)}`;
}

function overStageText(company: string, target: DropTarget): string {
  return `${company} is over ${slotText(target)}`;
}

function notOverStageText(company: string): string {
  return `${company} is not over a stage.`;
}

function droppedText(company: string, target: DropTarget): string {
  return `Dropped ${company} in ${slotText(target)}`;
}

/** A drop on the slot the card started from. */
function stayedText(company: string, source: DropTarget): string {
  return `${company} stays in ${slotText(source)}`;
}

function notMovedText(company: string): string {
  return `${company} was not moved.`;
}

function cancelledText(company: string, source: DropTarget): string {
  return `Move cancelled. ${company} is back in ${slotText(source)}`;
}

function isSameSlot(a: DropTarget, b: DropTarget): boolean {
  return a.status === b.status && a.index === b.index;
}

/** Announced after the `Move` button puts a card at the end of a stage. */
export function movedToStageText(
  company: string,
  status: ApplicationStatus,
): string {
  return `Moved ${company} to the end of ${APPLICATION_STATUS_LABELS[status]}.`;
}

/**
 * The dnd kit announcements for the board. The company names and the stage labels are read from
 * `stages`, so the text names the card and the stage, not the ids. Positions count the visible
 * cards, which is the board the user sees.
 */
export function createMoveAnnouncements(
  stages: readonly AnnouncementStage[],
): Announcements {
  const cardIds = toStageCardIds(stages);
  const companies = new Map(
    stages.flatMap((stage) =>
      stage.cards.map((card) => [card.id, card.company] as const),
    ),
  );

  // The slot the card holds now. Its own id as the over id resolves to its own slot.
  function sourceOf(activeId: string): {
    company: string;
    source: DropTarget;
  } | null {
    const company = companies.get(activeId);
    const source = getDropTarget(cardIds, activeId, activeId);
    return company !== undefined && source ? { company, source } : null;
  }

  return {
    onDragStart({ active }) {
      const found = sourceOf(String(active.id));
      return found ? pickedUpText(found.company, found.source) : undefined;
    },
    onDragOver({ active, over }) {
      const found = sourceOf(String(active.id));
      if (!found) return undefined;
      const target = over
        ? getDropTarget(cardIds, String(active.id), String(over.id))
        : null;
      if (!target) return notOverStageText(found.company);
      return isSameSlot(target, found.source)
        ? pickedUpText(found.company, found.source)
        : overStageText(found.company, target);
    },
    onDragEnd({ active, over }) {
      const found = sourceOf(String(active.id));
      if (!found) return undefined;
      const target = over
        ? getDropTarget(cardIds, String(active.id), String(over.id))
        : null;
      if (!target) return notMovedText(found.company);
      return isSameSlot(target, found.source)
        ? stayedText(found.company, found.source)
        : droppedText(found.company, target);
    },
    onDragCancel({ active }) {
      const found = sourceOf(String(active.id));
      return found ? cancelledText(found.company, found.source) : undefined;
    },
  };
}
