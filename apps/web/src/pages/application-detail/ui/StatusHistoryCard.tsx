import { useEffect, useId, useRef } from 'react';
import {
  type ApplicationStatus,
  type StatusChange,
  StageDot,
} from '@/entities/application';
import { formatDateWithYear } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { describeStatusChange } from '../model/status-change-text';
import styles from './StatusHistoryCard.module.css';

export interface StatusHistoryCardProps {
  /** The entries as the API sends them, oldest first, or `undefined` before the history has data. */
  items: readonly StatusChange[] | undefined;
  /** The stage the application has now. The newest entry is current only when it matches. */
  status: ApplicationStatus;
  /** The history failed to load. It matters only while `items` is `undefined`. */
  failed: boolean;
  /** A retry of the failed load is running. */
  retrying: boolean;
  onRetry: () => void;
}

/**
 * The status history of the application, newest first. Each entry is the text of its change and its
 * date. Only the newest entry can be the current stage, and only when it matches the stage the
 * application has now, so a move that is still being saved shows no current entry yet.
 */
export function StatusHistoryCard({
  items,
  status,
  failed,
  retrying,
  onRetry,
}: StatusHistoryCardProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Whether the Try again button holds the focus. It is removed when the list arrives, so the
  // heading takes the focus then; focus that the user moved elsewhere is left alone.
  const retryFocused = useRef(false);
  useEffect(() => {
    if (items === undefined || !retryFocused.current) return;
    retryFocused.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body) {
      headingRef.current?.focus();
    }
  }, [items]);

  // The API sends oldest first; the order of its entries is authoritative, so the list is reversed,
  // not sorted by time (two changes can share a timestamp).
  const newestFirst = items?.toReversed();

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className={styles.heading}
      >
        Status history
      </h2>

      {newestFirst === undefined ? (
        failed ? (
          <div className={styles.failure}>
            <p role="alert" className={styles.text}>
              Couldn't load the status history.
            </p>
            <Button
              variant="secondary"
              loading={retrying}
              onClick={onRetry}
              onFocus={() => {
                retryFocused.current = true;
              }}
              onBlur={() => {
                retryFocused.current = false;
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div
            className={styles.placeholder}
            role="status"
            aria-label="Loading status history"
            aria-busy="true"
          />
        )
      ) : newestFirst.length === 0 ? (
        <p className={styles.empty}>No status changes yet.</p>
      ) : (
        <ol className={styles.list}>
          {newestFirst.map((item, index) => {
            const current = index === 0 && item.toStatus === status;
            const isLast = index === newestFirst.length - 1;
            return (
              <li key={item.id} className={styles.entry}>
                <div className={styles.rail}>
                  <StageDot status={item.toStatus} hollow={!current} />
                  {isLast ? null : (
                    <span className={styles.line} aria-hidden="true" />
                  )}
                </div>
                <p className={styles.text}>
                  {describeStatusChange({
                    fromStatus: item.fromStatus,
                    toStatus: item.toStatus,
                  })}{' '}
                  <time dateTime={item.changedAt} className={styles.date}>
                    {formatDateWithYear(new Date(item.changedAt))}
                  </time>
                  {current ? (
                    <>
                      {' '}
                      <span className={styles.tag}>Current</span>
                    </>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
