import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '@/entities/application';

/** The visible cards of one stage, in board order. Ids only, so the logic has no DOM. */
export interface StageCardIds {
  status: ApplicationStatus;
  cardIds: readonly string[];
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
 * The number of slots a dragged card can take in a stage. Inside its own stage the card already
 * takes one of the slots; in any other stage it adds one more, so it can go at the end.
 */
export function stageSlots(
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
 * `overId` is a card id or a stage id (the status). Over a card, the card's index is the target
 * (the dragged card goes before it). Over the stage itself, the card goes to the end of another
 * stage; inside its own stage it keeps its current slot.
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

/**
 * The droppable id that a target sits on, the reverse of `getDropTarget`: the card currently at
 * the target index, or the stage itself for the end slot. `null` when the index is out of range
 * or the stage is unknown.
 */
export function getDropTargetId(
  stages: readonly StageCardIds[],
  target: Pick<DropTarget, 'status' | 'index'>,
): string | null {
  const stage = stages.find((candidate) => candidate.status === target.status);
  if (!stage || target.index < 0 || target.index > stage.cardIds.length) {
    return null;
  }
  return target.index < stage.cardIds.length
    ? (stage.cardIds[target.index] ?? null)
    : stage.status;
}
