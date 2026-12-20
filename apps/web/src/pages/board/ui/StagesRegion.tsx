import { useDroppable } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import { STAGES_REGION_ID } from '../model/collision-detection';
import styles from './StagesRegion.module.css';

export interface StagesRegionProps {
  /** The stage columns. */
  children: ReactNode;
  /** Whether a card is being dragged. The region then shows the grabbing cursor and no link works. */
  dragging: boolean;
}

/**
 * The Stages region of the desktop board: the row of stage columns, which scrolls sideways when it
 * does not fit. It is the boundary of the drop targets: a stage scrolled out of the visible part is
 * clipped by it, so the collision detection ignores it. Renders inside the `DndContext` of the board.
 *
 * While a card is dragged, the links and the cards inside get no pointer events: a release never lands
 * on a link or a Move button, and the cards show no hover state.
 */
export function StagesRegion({ children, dragging }: StagesRegionProps) {
  const { setNodeRef } = useDroppable({ id: STAGES_REGION_ID });

  return (
    <div
      ref={setNodeRef}
      role="region"
      aria-label="Stages"
      tabIndex={0}
      className={styles.columns}
      data-dragging={dragging || undefined}
    >
      {children}
    </div>
  );
}
