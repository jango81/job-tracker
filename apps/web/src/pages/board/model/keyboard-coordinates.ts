import type { KeyboardCoordinateGetter } from '@dnd-kit/core';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '@/entities/application';
import { type Box, type Point, topCentrePoint } from './collision-detection';
import {
  type DropTarget,
  getDropTarget,
  getDropTargetId,
  isApplicationStatus,
  type StageCardIds,
  stageSlots,
} from './drop-target';

export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

const ARROW_KEYS: readonly string[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
];

export function isArrowKey(code: string): code is ArrowKey {
  return ARROW_KEYS.includes(code);
}

/**
 * The target the arrow key moves to. Left and Right go to the adjacent stage in board order, even
 * an empty one, and keep the index clamped to the end of the new stage. Up and Down move one slot
 * inside the current stage. A move that would leave the board returns `current` unchanged.
 */
export function getNextKeyboardTarget(
  stages: readonly StageCardIds[],
  sourceStatus: ApplicationStatus,
  current: DropTarget,
  key: ArrowKey,
): DropTarget {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const stageIndex = APPLICATION_STATUSES.indexOf(current.status);
    const nextStatus =
      APPLICATION_STATUSES[stageIndex + (key === 'ArrowLeft' ? -1 : 1)];
    const stage = stages.find((candidate) => candidate.status === nextStatus);
    if (!nextStatus || !stage) return current;

    const total = stageSlots(stage, sourceStatus);
    return {
      status: stage.status,
      index: Math.min(current.index, total - 1),
      total,
    };
  }

  const currentStage = stages.find(
    (candidate) => candidate.status === current.status,
  );
  if (!currentStage) return current;

  const total = stageSlots(currentStage, sourceStatus);
  const index = current.index + (key === 'ArrowUp' ? -1 : 1);
  if (index < 0 || index >= total) return current;
  return { status: current.status, index, total };
}

/**
 * The point the dragged card must reach to land on `target`: the top centre of the card under the
 * target index (1 px inside), or below the last card for the end slot of a stage. `null` when a
 * box is missing.
 */
function targetPoint(
  stages: readonly StageCardIds[],
  target: DropTarget,
  boxOf: (id: string) => Box | undefined,
): Point | null {
  const stage = stages.find((candidate) => candidate.status === target.status);
  const droppableId = getDropTargetId(stages, target);
  if (!stage || droppableId === null) return null;

  if (droppableId !== stage.status) {
    const box = boxOf(droppableId);
    return box ? topCentrePoint(box) : null;
  }

  const stageBox = boxOf(stage.status);
  if (!stageBox) return null;
  const centreX = stageBox.left + stageBox.width / 2;
  const lastId = stage.cardIds.at(-1);
  if (lastId === undefined) return { x: centreX, y: stageBox.top + 1 };

  const lastBox = boxOf(lastId);
  return lastBox ? { x: centreX, y: lastBox.top + lastBox.height + 1 } : null;
}

interface PositionedCard {
  id: string;
  top: number;
}

function readCardStatus(data: unknown): ApplicationStatus | null {
  if (typeof data !== 'object' || data === null || !('status' in data)) {
    return null;
  }
  return isApplicationStatus(data.status) ? data.status : null;
}

type KeyboardContext = Parameters<KeyboardCoordinateGetter>[1]['context'];

/**
 * The stages of the board as the dnd kit context sees them. A droppable whose id is a status is the
 * stage; every other droppable is a card, and its status comes from its `data`. Cards are sorted by
 * their top edge, so the order is the order on screen.
 */
function readStages(context: KeyboardContext): StageCardIds[] {
  const cardsByStatus = new Map<ApplicationStatus, PositionedCard[]>();
  for (const container of context.droppableContainers.getEnabled()) {
    const id = String(container.id);
    if (isApplicationStatus(id)) continue;

    const status = readCardStatus(container.data.current);
    const box = context.droppableRects.get(container.id);
    if (status === null || !box) continue;

    const cards = cardsByStatus.get(status) ?? [];
    cards.push({ id, top: box.top });
    cardsByStatus.set(status, cards);
  }

  return APPLICATION_STATUSES.map((status) => ({
    status,
    cardIds: (cardsByStatus.get(status) ?? [])
      .sort((a, b) => a.top - b.top)
      .map((card) => card.id),
  }));
}

/**
 * The keyboard coordinates for dnd kit. Arrow keys move the dragged card to the next target from
 * `getNextKeyboardTarget`; the sensor then reports the translated rect, and the collision detection
 * finds the droppable under its top centre. Other keys are left to the sensor.
 */
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { active, context, currentCoordinates },
) => {
  if (!isArrowKey(event.code)) return undefined;
  event.preventDefault();

  // The sensor passes the id of the dragged item here, not its `Active` object.
  const activeId = String(active);
  const dragged = context.collisionRect;
  if (!dragged) return undefined;
  const stages = readStages(context);
  const source = stages.find((stage) => stage.cardIds.includes(activeId));
  if (!source) return undefined;

  const ownSlot: DropTarget = {
    status: source.status,
    index: source.cardIds.indexOf(activeId),
    total: source.cardIds.length,
  };
  const over = context.over
    ? getDropTarget(stages, activeId, String(context.over.id))
    : null;
  const current = over ?? ownSlot;

  const next = getNextKeyboardTarget(
    stages,
    source.status,
    current,
    event.code,
  );
  const boxOf = (id: string) => context.droppableRects.get(id);
  const point = targetPoint(stages, next, boxOf);
  if (!point) return undefined;

  const from = topCentrePoint(dragged);
  return {
    x: currentCoordinates.x + (point.x - from.x),
    y: currentCoordinates.y + (point.y - from.y),
  };
};
