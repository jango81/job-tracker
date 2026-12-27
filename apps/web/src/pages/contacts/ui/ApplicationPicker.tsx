import { Search } from 'lucide-react';
import { useMemo, useState, type Ref } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  CONTACT_LIMITS,
  StageDot,
  useBoard,
} from '@/entities/application';
import { Button, ButtonLink, VisuallyHidden } from '@/shared/ui';
import {
  filterApplications,
  isContactLimitReached,
  listApplications,
  type PickerApplication,
} from '../model/application-picker';
import styles from './ApplicationPicker.module.css';

export interface ApplicationPickerProps {
  /** The search field, which the dialog focuses when it opens. */
  inputRef: Ref<HTMLInputElement>;
}

/**
 * The applications to choose from when adding a contact. Each one links to its page, where contacts
 * are added. The list loads when the dialog opens, and the text narrows it by company and role.
 */
export function ApplicationPicker({ inputRef }: ApplicationPickerProps) {
  const board = useBoard();
  const [query, setQuery] = useState('');
  const applications = useMemo(
    () => (board.data === undefined ? undefined : listApplications(board.data)),
    [board.data],
  );
  const shown = useMemo(
    () =>
      applications === undefined
        ? undefined
        : filterApplications(applications, query),
    [applications, query],
  );

  return (
    <div className={styles.picker}>
      <label className={styles.field}>
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        <VisuallyHidden>Search applications</VisuallyHidden>
        <input
          ref={inputRef}
          type="search"
          className={styles.input}
          placeholder="Search company or role"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {applications === undefined ? (
        board.isError ? (
          <section className={styles.state}>
            <p role="alert" className={styles.stateTitle}>
              We could not load your applications
            </p>
            <p className={styles.stateText}>
              Check your connection and try again.
            </p>
            <Button
              variant="secondary"
              loading={board.isFetching}
              onClick={() => void board.refetch()}
            >
              Try again
            </Button>
          </section>
        ) : (
          <p role="status" className={styles.stateText}>
            Loading applications…
          </p>
        )
      ) : applications.length === 0 ? (
        <section className={styles.state}>
          <p className={styles.stateTitle}>No applications yet</p>
          <p className={styles.stateText}>
            Add an application first, then add its contacts on its page.
          </p>
          <ButtonLink to="/applications/new" variant="secondary">
            Add application
          </ButtonLink>
        </section>
      ) : shown !== undefined && shown.length === 0 ? (
        <section className={styles.state}>
          <p className={styles.stateTitle}>
            No applications match “{query.trim()}”
          </p>
          <p className={styles.stateText}>Try a company or a role.</p>
        </section>
      ) : (
        <ul className={styles.list}>
          {shown?.map((application) => (
            <li key={application.id}>
              <ApplicationRow application={application} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ApplicationRow({ application }: { application: PickerApplication }) {
  return (
    <Link
      to={`/applications/${encodeURIComponent(application.id)}`}
      className={styles.row}
    >
      <span className={styles.company}>{application.company}</span>
      <span className={styles.role}>{application.role}</span>
      <span className={styles.stage}>
        <StageDot status={application.status} />
        {APPLICATION_STATUS_LABELS[application.status]}
      </span>
      {isContactLimitReached(application) ? (
        <span className={styles.full}>
          Full: {application.contactCount} of {CONTACT_LIMITS.maxPerApplication}{' '}
          contacts. Remove one on the application page first.
        </span>
      ) : null}
    </Link>
  );
}
