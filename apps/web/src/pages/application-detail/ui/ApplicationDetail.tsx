import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ApplicationLoadError,
  ApplicationNotFound,
  useApplicationHistory,
  useApplicationLoad,
} from '@/entities/application';
import { focusMainContent } from '@/widgets/app-shell';
import { getAppliedDate } from '../model/applied-date';
import { getHistoryLoadFlags } from '../model/history-load-flags';
import { useIsDeleting } from '../model/use-delete-application';
import { useSaveNextStep } from '../model/use-save-next-step';
import { useSaveNotes } from '../model/use-save-notes';
import { ApplicationHeader } from './ApplicationHeader';
import { NextStepCard } from './NextStepCard';
import { NotesCard } from './NotesCard';
import { RecruiterContactsCard } from './RecruiterContactsCard';
import { StatusHistoryCard } from './StatusHistoryCard';
import { VacancyCard } from './VacancyCard';
import { VacancyMatchCard } from './VacancyMatchCard';
import styles from './ApplicationDetail.module.css';

export interface ApplicationDetailProps {
  /** A UUID: the page checks it before it renders this component. */
  id: string;
}

/**
 * One application. The application decides what the page shows; the history adds the Applied date to
 * the subtitle and its own status history card, and never blocks the page. Keyed by `id` in the page,
 * so a failure shown for one application never carries over to another.
 */
export function ApplicationDetail({ id }: ApplicationDetailProps) {
  const { application, load, notFoundNow, retry, dataUpdatedAt } =
    useApplicationLoad(id);
  // The reference time of the next step: the last load or write, not a clock read during render.
  const now = useMemo(() => new Date(dataUpdatedAt), [dataUpdatedAt]);
  const nextStep = useSaveNextStep(id);
  const notesSave = useSaveNotes(id);
  const history = useApplicationHistory(id);
  // The history failure shown on the previous render, kept as state, so a retry or a load that runs
  // again after a pause does not fall back to the placeholder. It is remembered only while the card is
  // on screen (the application is shown): while the page shows its own error or placeholder, the card
  // is not there, and a failure from that time must not greet the card when the application arrives.
  // Set during render, so no frame shows the wrong state.
  const [historyFailureShown, setHistoryFailureShown] = useState(false);
  const historyFlags = getHistoryLoadFlags(
    {
      hasData: history.data !== undefined,
      isError: history.isError,
      fetchStatus: history.fetchStatus,
    },
    historyFailureShown,
  );
  const rememberHistoryFailure =
    application !== undefined && historyFlags.failureShown;
  if (rememberHistoryFailure !== historyFailureShown) {
    setHistoryFailureShown(rememberHistoryFailure);
  }
  // A delete that is pending, or has succeeded on this page: while the application is still on screen,
  // no reload that answers not found replaces it. Without an application on screen, not found shows.
  const deleting = useIsDeleting(id);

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

  const hideNotFound = deleting && application !== undefined;
  const showNotFound =
    !hideNotFound && (notFoundNow || load.failure === 'not-found');
  const notFoundRef = useRef<HTMLHeadingElement>(null);
  // The not-found page replaces whatever had the focus: the Try again button, or a form whose save found
  // the application gone. When the focus was lost to the body, it goes to the heading after Try again, and
  // to the page content otherwise, as after a delete (18.3). A focus that moved elsewhere is left alone.
  useEffect(() => {
    if (!showNotFound) return;
    const retried = retryFocused.current;
    retryFocused.current = false;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    if (retried) {
      notFoundRef.current?.focus();
    } else {
      focusMainContent();
    }
  }, [showNotFound]);

  if (showNotFound) {
    return (
      <Frame>
        <ApplicationNotFound headingRef={notFoundRef} />
      </Frame>
    );
  }

  if (application !== undefined) {
    const applied = getAppliedDate(history.data?.items, history.isError);
    return (
      <Frame wide>
        <ApplicationHeader
          application={application}
          applied={applied}
          headingRef={headingRef}
        />
        <div className={styles.columns}>
          <div className={styles.main}>
            <NextStepCard
              nextStepAt={application.nextStepAt}
              nextStepLabel={application.nextStepLabel}
              status={application.status}
              company={application.company}
              now={now}
              announcement={nextStep.announcement}
              onMarkDone={() => {
                nextStep.announce('Next step marked done.');
                nextStep.save({ nextStepAt: null, nextStepLabel: null });
              }}
              onSave={(patch, announcement) => {
                nextStep.announce(announcement);
                nextStep.save(patch);
              }}
            />
            <VacancyCard
              vacancyUrl={application.vacancyUrl}
              createdAt={application.createdAt}
            />
            <NotesCard
              notes={application.notes}
              announcement={notesSave.announcement}
              onSave={(notes, announcement) => {
                notesSave.announce(announcement);
                notesSave.save({ notes });
              }}
            />
          </div>
          <div className={styles.side}>
            <RecruiterContactsCard
              applicationId={id}
              contacts={application.contacts}
            />
            {/* The match card has no focusable content, so on narrow screens it moves to the end (CSS order). */}
            <div className={styles.match}>
              <VacancyMatchCard />
            </div>
          </div>
          <div className={styles.history}>
            <StatusHistoryCard
              items={history.data?.items}
              status={application.status}
              failed={historyFlags.failed}
              retrying={historyFlags.retrying}
              onRetry={() => {
                void history.refetch();
              }}
            />
          </div>
        </div>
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

interface FrameProps {
  children: ReactNode;
  /** The application page: two columns from 1200 px. The other states keep the narrow page. */
  wide?: boolean;
}

function Frame({ children, wide = false }: FrameProps) {
  return (
    <div className={wide ? `${styles.page} ${styles.wide}` : styles.page}>
      {children}
    </div>
  );
}
