import { useId } from 'react';
import { countNextSteps, useBoard } from '@/entities/application';
import styles from './ThisWeekCard.module.css';

/**
 * The "This week" card of the mobile menu: how many applications are overdue or due soon. It uses
 * the time of the last board load, as the board chips do, so both show the same numbers. A pill
 * with a zero count is left out, and the card is hidden when nothing is due or there is no board.
 */
export function ThisWeekCard() {
  const board = useBoard();
  const titleId = useId();
  if (board.data === undefined) {
    return null;
  }

  const { overdue, soon } = countNextSteps(
    board.data,
    new Date(board.dataUpdatedAt),
  );
  if (overdue === 0 && soon === 0) {
    return null;
  }

  return (
    <section aria-labelledby={titleId} className={styles.card}>
      <h2 id={titleId} className={styles.title}>
        This week
      </h2>
      <ul className={styles.pills}>
        {overdue > 0 ? (
          <li className={styles.pill} data-tone="overdue">
            {overdue} overdue
          </li>
        ) : null}
        {soon > 0 ? (
          <li className={styles.pill} data-tone="soon">
            {soon} due soon
          </li>
        ) : null}
      </ul>
    </section>
  );
}
