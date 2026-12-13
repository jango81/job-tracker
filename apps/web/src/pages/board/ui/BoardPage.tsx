import { useBoard } from '@/entities/application';
import { countActiveApplications } from '../model/count-active-applications';
import { StageColumn } from './StageColumn';
import styles from './BoardPage.module.css';

/**
 * The board page. The heading stays on screen in every state; the count and the stage columns
 * appear once data exists. Cached data stays visible when a background refetch fails, so the error
 * shows only without data. The columns scroll sideways inside their own region, never the page.
 */
export function BoardPage() {
  const board = useBoard();
  const data = board.data;
  // The time of the last successful load, so the labels follow the data and a refetch on the
  // next day updates them, even when the board itself did not change.
  const now = new Date(board.dataUpdatedAt);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Board</h1>
        {data !== undefined ? (
          <p className={styles.count}>
            {activeLabel(countActiveApplications(data))}
          </p>
        ) : null}
      </header>
      {data === undefined && board.isError ? (
        <p role="alert" className={styles.message}>
          We could not load your board. Check your connection and reload the
          page.
        </p>
      ) : null}
      {data === undefined && !board.isError ? (
        <p role="status" className={styles.message}>
          Loading your board…
        </p>
      ) : null}
      {data !== undefined ? (
        <div
          role="region"
          aria-label="Stages"
          tabIndex={0}
          className={styles.columns}
        >
          {data.columns.map((column) => (
            <StageColumn
              key={column.status}
              status={column.status}
              count={column.cards.length}
              cards={column.cards}
              now={now}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function activeLabel(count: number): string {
  return count === 1 ? '1 active application' : `${count} active applications`;
}
