import { ArrowUpLeft, Clock } from 'lucide-react';
import { useId } from 'react';
import styles from './RecentSearches.module.css';

export interface RecentSearchesProps {
  /** Newest first. */
  searches: readonly string[];
  onPick: (text: string) => void;
  onClear: () => void;
}

/** The searches the user made in this tab. A tap runs the search again. */
export function RecentSearches({
  searches,
  onPick,
  onClear,
}: RecentSearchesProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <div className={styles.heading}>
        <h2 id={headingId} className={styles.title}>
          Recent
        </h2>
        {searches.length > 0 ? (
          <button
            type="button"
            className={styles.clear}
            aria-label="Clear recent searches"
            onClick={onClear}
          >
            Clear
          </button>
        ) : null}
      </div>
      {searches.length === 0 ? (
        <p className={styles.empty}>No recent searches.</p>
      ) : (
        <ul className={styles.list}>
          {searches.map((text) => (
            <li key={text}>
              <button
                type="button"
                className={styles.row}
                onClick={() => {
                  onPick(text);
                }}
              >
                <Clock
                  className={styles.icon}
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className={styles.text}>{text}</span>
                <ArrowUpLeft
                  className={styles.icon}
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
