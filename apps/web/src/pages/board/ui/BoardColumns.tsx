import {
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
  type BoardCard,
} from '@/entities/application';
import { createBoardCollisionDetection } from '../model/collision-detection';
import type { FilteredColumn } from '../model/filter-board';
import { createMoveAnnouncements } from '../model/move-announcements';
import { createDragClickGuard } from '../model/drag-click-guard';
import { StageColumn } from './StageColumn';
import styles from './BoardColumns.module.css';

export interface BoardColumnsProps {
  /** The stages in status order, with the cards that pass the filters. */
  columns: readonly FilteredColumn[];
  /** The current time, for the next-step labels of the cards. */
  now: Date;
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
 * Dropping does not move the card yet: the move is saved in phase 16.4.
 */
export function BoardColumns({ columns, now }: BoardColumnsProps) {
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
    () =>
      createBoardCollisionDetection(
        columns.map(({ status, cards }) => ({
          status,
          cardIds: cards.map((card) => card.id),
        })),
      ),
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
      // Nothing is saved on a drop: no request and no cache write until phase 16.4.
      onDragEnd={() => setActiveId(null)}
      onDragCancel={() => setActiveId(null)}
    >
      <div
        role="region"
        aria-label="Stages"
        tabIndex={0}
        className={styles.columns}
      >
        {columns.map((column) => (
          <StageColumn
            key={column.status}
            status={column.status}
            count={column.count}
            cards={column.cards}
            now={now}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged ? (
          // A copy of the card. Its link is inert and hidden, so it is neither focused nor read.
          <div inert aria-hidden="true">
            <ApplicationCard
              card={dragged.card}
              status={dragged.status}
              now={now}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
