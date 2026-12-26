import { useId } from 'react';
import styles from './VacancyMatchCard.module.css';

/**
 * A placeholder for the vacancy match feature, which is not built yet. It has no actions and no
 * links: it only tells the user what the slot will do, so it can never be mistaken for a working tool.
 */
export function VacancyMatchCard() {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          Vacancy match
        </h2>
        <span className={styles.badge}>Coming later</span>
      </div>
      <p className={styles.text}>
        This slot will compare the vacancy with your profile and suggest what to
        prepare for the interview.
      </p>
    </section>
  );
}
