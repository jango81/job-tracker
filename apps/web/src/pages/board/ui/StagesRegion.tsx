import { useDroppable } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import { STAGES_REGION_ID } from '../model/collision-detection';
import styles from './StagesRegion.module.css';

export interface StagesRegionProps {
  /** The stage columns. */
  children: ReactNode;
}

/**
 * The Stages region of the desktop board: the row of stage columns, which scrolls sideways when it
 * does not fit. It is the boundary of the drop targets: a stage scrolled out of the visible part is
 * clipped by it, so the collision detection ignores it. Renders inside the `DndContext` of the board.
 */
export function StagesRegion({ children }: StagesRegionProps) {
  const { setNodeRef } = useDroppable({ id: STAGES_REGION_ID });

  return (
    <div
      ref={setNodeRef}
      role="region"
      aria-label="Stages"
      tabIndex={0}
      className={styles.columns}
    >
      {children}
    </div>
  );
}
