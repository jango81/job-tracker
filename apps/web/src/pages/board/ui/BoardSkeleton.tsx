import { APPLICATION_STATUSES } from '@/entities/application';
import { VisuallyHidden } from '@/shared/ui';
import type { BoardLayout } from '../model/filter-board';
import styles from './BoardSkeleton.module.css';

const CHIP_SLOTS = ['all', 'overdue', 'soon'];
const CARD_SLOTS = ['first', 'second', 'third'];

export interface BoardSkeletonProps {
  /** The layout the board will show: the columns on desktop, the stage tabs on mobile. */
  layout: BoardLayout;
}

/**
 * The placeholder of the first board load, in the shape of the board. Its blocks are decorative;
 * the status text is the only thing a screen reader gets.
 */
export function BoardSkeleton({ layout }: BoardSkeletonProps) {
  return (
    <div role="status" className={styles.skeleton} data-layout={layout}>
      <VisuallyHidden>Loading your board…</VisuallyHidden>
      <div aria-hidden="true" className={styles.subtitle} />
      <div aria-hidden="true" className={styles.chips}>
        {CHIP_SLOTS.map((slot) => (
          <span key={slot} className={`${styles.block} ${styles.chip}`} />
        ))}
      </div>
      {layout === 'desktop' ? (
        <div aria-hidden="true" className={styles.columns}>
          {APPLICATION_STATUSES.map((status) => (
            <div key={status} className={styles.column}>
              <span className={`${styles.block} ${styles.columnHeader}`} />
              {CARD_SLOTS.map((slot) => (
                <span key={slot} className={`${styles.block} ${styles.card}`} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div aria-hidden="true" className={styles.tabs}>
            {APPLICATION_STATUSES.map((status) => (
              <span key={status} className={`${styles.block} ${styles.tab}`} />
            ))}
          </div>
          <div aria-hidden="true" className={styles.cards}>
            {CARD_SLOTS.map((slot) => (
              <span key={slot} className={`${styles.block} ${styles.card}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
