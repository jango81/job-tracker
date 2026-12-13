import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TONES,
  type ApplicationStatus,
  type BoardCard,
  getCardNextStep,
} from '@/entities/application';
import { getInitials } from '@/shared/lib';
import { DateChip, StatusBadge } from '@/shared/ui';
import { highlightApplication } from '../../model/mobile-search/highlight-match';
import { HighlightedText } from './HighlightedText';
import styles from './ApplicationMatch.module.css';

export interface ApplicationMatchProps {
  status: ApplicationStatus;
  card: BoardCard;
  /** The current time, for the next-step label. */
  now: Date;
  /** The trimmed search text, which is marked in the company and the role. */
  query: string;
}

/** One search result: a link to the application, with the matches marked. */
export function ApplicationMatch({
  status,
  card,
  now,
  query,
}: ApplicationMatchProps) {
  const nextStep = getCardNextStep(card, status, now);
  const text = highlightApplication(card.company, card.role, query);

  return (
    <Link to={`/applications/${card.id}`} className={styles.link}>
      <span className={styles.avatar} aria-hidden="true">
        {getInitials(card.company)}
      </span>
      <span className={styles.text}>
        <span className={styles.company}>
          <HighlightedText segments={text.company} />
        </span>
        <span className={styles.role}>
          <HighlightedText segments={text.role} />
        </span>
        <span className={styles.meta}>
          <StatusBadge
            label={APPLICATION_STATUS_LABELS[status]}
            tone={APPLICATION_STATUS_TONES[status]}
          />
          <DateChip tone={nextStep.tone} label={nextStep.label} />
        </span>
      </span>
      <ChevronRight
        className={styles.chevron}
        size={18}
        strokeWidth={2.2}
        aria-hidden="true"
      />
    </Link>
  );
}
