import { useEffect, useRef, type ReactNode } from 'react';
import {
  ApplicationLoadError,
  ApplicationNotFound,
  useApplicationHistory,
  useApplicationLoad,
} from '@/entities/application';
import { getAppliedDate } from '../model/applied-date';
import styles from './ApplicationDetail.module.css';

export interface ApplicationDetailProps {
  /** A UUID: the page checks it before it renders this component. */
  id: string;
}

/**
 * One application. The application decides what the page shows; the history only adds the Applied
 * date to the subtitle, so it never blocks the page. Keyed by `id` in the page, so a failure shown
 * for one application never carries over to another.
 */
export function ApplicationDetail({ id }: ApplicationDetailProps) {
  const { application, load, notFoundNow, retry } = useApplicationLoad(id);
  const history = useApplicationHistory(id);

  const headingRef = useRef<HTMLHeadingElement>(null);
  // Whether the Try again button holds the focus. It is removed when the application arrives, so the
  // heading takes the focus then; focus that moved elsewhere is left alone.
  const retryFocused = useRef(false);
  useEffect(() => {
    if (application === undefined || !retryFocused.current) return;
    retryFocused.current = false;
    // Only when the focus was really lost with the button. Any other element the user moved to keeps it.
    const active = document.activeElement;
    if (active === null || active === document.body) {
      headingRef.current?.focus();
    }
  }, [application]);

  if (notFoundNow || load.failure === 'not-found') {
    return (
      <Frame>
        <ApplicationNotFound />
      </Frame>
    );
  }

  if (application !== undefined) {
    const applied = getAppliedDate(history.data?.items, history.isError);
    const subtitle =
      applied.kind === 'date'
        ? `${application.company} · Applied ${applied.label}`
        : application.company;
    return (
      <Frame>
        <header className={styles.header}>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            {application.role}
          </h1>
          <p className={styles.subtitle}>{subtitle}</p>
        </header>
      </Frame>
    );
  }

  if (load.failure === 'error') {
    return (
      <Frame>
        <ApplicationLoadError
          retrying={load.retrying}
          onRetry={() => {
            retry();
            if (history.isError) {
              void history.refetch();
            }
          }}
          onRetryFocusChange={(focused) => {
            retryFocused.current = focused;
          }}
        />
      </Frame>
    );
  }

  return (
    <Frame>
      <div
        className={styles.placeholder}
        role="status"
        aria-label="Loading application"
        aria-busy="true"
      />
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return <div className={styles.page}>{children}</div>;
}
