import {
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useEffect, useMemo, useState } from 'react';
import {
  ApplicationCard,
  type ApplicationStatus,
  type Board,
  type BoardCard,
} from '@/entities/application';
import { getCardMove } from '../model/card-move';
import { createBoardCollisionDetection } from '../model/collision-detection';
import type { FilteredColumn } from '../model/filter-board';
import { createMoveAnnouncements } from '../model/move-announcements';
import { createDragClickGuard } from '../model/drag-click-guard';
import { getDropTarget, toStageCardIds } from '../model/drop-target';
import type {
  CardMoveStates,
  MoveApplicationVariables,
} from '../model/use-move-application';
import { StageColumn } from './StageColumn';
import { StagesRegion } from './StagesRegion';
import styles from './BoardColumns.module.css';

export interface BoardColumnsProps {
  /** The full board that `columns` were filtered from, to find the real position of a drop. */
  board: Board;
  /** The stages in status order, with the cards that pass the filters. */
  columns: readonly FilteredColumn[];
  /** The current time, for the next-step labels of the cards. */
  now: Date;
  /** What to show on the cards that are being saved or were just put back, by card id. */
  moveStates: CardMoveStates;
  /** Called with the target place when a drop changes the place of a card. */
  onMove: (move: MoveApplicationVariables) => void;
}

function findCard(
  columns: readonly FilteredColumn[],
  id: string,
): { card: BoardCard; status: ApplicationStatus } | null {
  for (const column of columns) {
    const card = column.cards.find((candidate) => candidate.id === id);
    if (card) return { card, status: column.status };
  }
  return null;
}

/**
 * The desktop stages with drag and drop by mouse or touch, announced as it goes. There is no
 * keyboard drag: the `Move` button of phase 16.6 is the way to move a card without a pointer.
 * A drop that changes the place of a card calls `onMove`, which must change the board at once: dnd
 * kit drops its transforms in the same commit.
 */
export function BoardColumns({
  board,
  columns,
  now,
  moveStates,
  onMove,
}: BoardColumnsProps) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );
  const announcements = useMemo(
    () => createMoveAnnouncements(columns),
    [columns],
  );
  const collisionDetection = useMemo(
    () => createBoardCollisionDetection(toStageCardIds(columns)),
    [columns],
  );
  const [clickGuard] = useState(() => createDragClickGuard());
  useEffect(() => () => clickGuard.dispose(), [clickGuard]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const dragged = activeId === null ? null : findCard(columns, activeId);

  function handleDragStart({ active }: DragStartEvent) {
    // The release of the drag ends with a click on the card link.
    clickGuard.start();
    setActiveId(String(active.id));
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    const id = String(active.id);
    const source = findCard(columns, id);
    if (!source || !over) return;
    const visible = toStageCardIds(columns);
    const target = getDropTarget(visible, id, String(over.id));
    if (!target) return;
    const move = getCardMove(
      visible,
      toStageCardIds(board.columns),
      id,
      target,
    );
    if (move) onMove({ id, company: source.card.company, ...move });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{
        announcements,
        // dnd kit's default text explains a keyboard drag, which the board does not have.
        screenReaderInstructions: { draggable: '' },
      }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <StagesRegion dragging={activeId !== null}>
        {columns.map((column) => (
          <StageColumn
            key={column.status}
            status={column.status}
            count={column.count}
            cards={column.cards}
            now={now}
            moveStates={moveStates}
          />
        ))}
      </StagesRegion>
      <DragOverlay dropAnimation={null} className={styles.overlay}>
        {dragged ? (
          // A copy of the card. Its link is inert and hidden, so it is neither focused nor read. It
          // gets no move state: the lifted look replaces it until the drop.
          <div inert aria-hidden="true">
            <ApplicationCard
              card={dragged.card}
              status={dragged.status}
              now={now}
              lifted
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
