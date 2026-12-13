import { useBoard } from '@/entities/application';
import { countActiveApplications } from '../model/count-active-applications';
import styles from './BoardPage.module.css';

/**
 * The board page. The heading stays on screen in every state; the count appears once data exists.
 * Cached data stays visible when a background refetch fails, so the error shows only without data.
 */
export function BoardPage() {
  const board = useBoard();
  const data = board.data;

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
    </div>
  );
}

function activeLabel(count: number): string {
  return count === 1 ? '1 active application' : `${count} active applications`;
}
