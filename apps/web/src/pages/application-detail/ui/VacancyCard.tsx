import { useId } from 'react';
import { ExternalLink, Link as LinkIcon } from 'lucide-react';
import { formatShortDate, formatWebLinkText, parseWebLink } from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import styles from './VacancyCard.module.css';

export interface VacancyCardProps {
  /** The vacancy link as the API sends it, or null when none is saved. */
  vacancyUrl: string | null;
  /** The time the application was saved, as an ISO string. */
  createdAt: string;
}

/**
 * The vacancy of the application: the link, or a note that none is saved, and the date it was
 * saved. The link is shown only when it is an http or https link; any other saved value is shown
 * as plain text, so it can never become a clickable href. Editing the link is done in the header.
 */
export function VacancyCard({ vacancyUrl, createdAt }: VacancyCardProps) {
  const headingId = useId();
  const hasLink = vacancyUrl !== null && vacancyUrl !== '';
  const url = hasLink ? parseWebLink(vacancyUrl) : null;

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId} className={styles.heading}>
        Vacancy
      </h2>

      {!hasLink ? (
        <p className={styles.empty}>No vacancy link saved.</p>
      ) : url === null ? (
        <div className={styles.row}>
          <LinkIcon className={styles.icon} size={16} aria-hidden="true" />
          <span className={styles.rawText}>{vacancyUrl}</span>
        </div>
      ) : (
        <a
          className={`${styles.row} ${styles.link}`}
          href={url.href}
          target="_blank"
          rel="noopener noreferrer"
          title={url.href}
        >
          <LinkIcon className={styles.icon} size={16} aria-hidden="true" />
          <span className={styles.text}>
            {formatWebLinkText(url)}{' '}
            <VisuallyHidden>(opens in a new tab)</VisuallyHidden>
          </span>
          <ExternalLink className={styles.icon} size={16} aria-hidden="true" />
        </a>
      )}

      <p className={styles.meta}>
        Saved {formatShortDate(new Date(createdAt))}
      </p>
    </section>
  );
}
