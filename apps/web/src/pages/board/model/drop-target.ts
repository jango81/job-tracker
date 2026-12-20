import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '@/entities/application';

/** The visible cards of one stage, in board order. Ids only, so the logic has no DOM. */
export interface StageCardIds {
  status: ApplicationStatus;
  cardIds: readonly string[];
}

/** The card ids of each stage, in board order, from the stages the board renders. */
export function toStageCardIds(
  stages: readonly {
    status: ApplicationStatus;
    cards: readonly { id: string }[];
  }[],
): StageCardIds[] {
  return stages.map(({ status, cards }) => ({
    status,
    cardIds: cards.map((card) => card.id),
  }));
}

/**
 * Where a dragged card would land. `index` is the position among the visible cards of the stage
 * (0-based) and `total` is the number of slots in that stage, so `index + 1 of total` is the
 * position the user hears and sees.
 */
export interface DropTarget {
  status: ApplicationStatus;
  index: number;
  total: number;
}

/** True when `value` is one of the stages, which is also the id of its droppable. */
export function isApplicationStatus(
  value: unknown,
): value is ApplicationStatus {
  return (
    typeof value === 'string' &&
    (APPLICATION_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * True when the droppable `overId` lies in `stage`: its own id (the status) or one of its cards. A
 * card of another stage, the Stages region and unknown ids are not in it.
 */
export function isOverStage(stage: StageCardIds, overId: string): boolean {
  return overId === stage.status || stage.cardIds.includes(overId);
}

/** The vertical extent of one card on screen. */
export interface CardSpan {
  id: string;
  top: number;
  bottom: number;
}

/**
 * The card whose slot the pointer is at, for a pointer at height `y` in a stage with these cards.
 * `null` means the end slot of another stage. Each slot covers the card and the gap above it, so
 * the header and the gaps between the cards never jump to another slot.
 *
 * In another stage, a gap means the card below it, and the lower half of the last card is already
 * the end slot: a full stage has almost no space under that card. In its own stage, a gap means the
 * neighbor closer to the slot the card started from, and below the last card means the last slot.
 */
export function getCardIdAtY(
  cards: readonly CardSpan[],
  activeId: string,
  y: number,
): string | null {
  const activeIndex = cards.findIndex((card) => card.id === activeId);
  const nextIndex = cards.findIndex((card) => card.bottom >= y);
  const next = cards[nextIndex];

  if (activeIndex === -1) {
    if (!next) return null;
    const inLowerHalf = y > (next.top + next.bottom) / 2;
    return nextIndex === cards.length - 1 && inLowerHalf ? null : next.id;
  }

  if (!next) return cards.at(-1)?.id ?? null;
  const inGapBelowSource = nextIndex > activeIndex && y < next.top;
  return (inGapBelowSource ? cards[nextIndex - 1] : next)?.id ?? null;
}

/**
 * The number of slots a dragged card can take in a stage. Inside its own stage the card already
 * takes one of the slots; in any other stage it adds one more, so it can go at the end.
 */
function stageSlots(
  stage: StageCardIds,
  sourceStatus: ApplicationStatus,
): number {
  return stage.status === sourceStatus
    ? stage.cardIds.length
    : stage.cardIds.length + 1;
}

/**
 * The drop target under the droppable `overId`, or `null` when either id is unknown.
 *
 * `overId` is a card id or a stage id (the status). Over a card in another stage, the dragged
 * card goes before that card. Over a card in its own stage, the card takes that card's index: after
 * it when moving down, before it when moving up (`[A, B, C]` with A over C is position 3 of 3).
 * Over the stage itself, the card goes to the end of another stage. Inside its own stage it keeps
 * its slot: a fallback for when no card of the stage has a measured rect, because the collision
 * detection otherwise picks the card (see `getCardIdAtY`).
 */
export function getDropTarget(
  stages: readonly StageCardIds[],
  activeId: string,
  overId: string,
): DropTarget | null {
  const source = stages.find((stage) => stage.cardIds.includes(activeId));
  if (!source) return null;

  const stage = stages.find((candidate) => candidate.status === overId);
  if (stage) {
    return stage.status === source.status
      ? {
          status: source.status,
          index: source.cardIds.indexOf(activeId),
          total: source.cardIds.length,
        }
      : {
          status: stage.status,
          index: stage.cardIds.length,
          total: stageSlots(stage, source.status),
        };
  }

  for (const candidate of stages) {
    const index = candidate.cardIds.indexOf(overId);
    if (index !== -1) {
      return {
        status: candidate.status,
        index,
        total: stageSlots(candidate, source.status),
      };
    }
  }
  return null;
}
