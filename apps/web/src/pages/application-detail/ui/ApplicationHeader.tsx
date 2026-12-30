import type { RefObject } from 'react';
import { ChevronLeft } from 'lucide-react';
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TONES,
  boardPathForStage,
  CompanyAvatar,
  type Application,
} from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { ButtonLink, StatusBadge } from '@/shared/ui';
import type { AppliedDate } from '../model/applied-date';
import { useStageChange } from '../model/use-stage-change';
import { MoreActions } from './MoreActions';
import { StageSelect } from './StageSelect';
import styles from './ApplicationHeader.module.css';

export interface ApplicationHeaderProps {
  application: Application;
  /** The "Applied {date}" part of the subtitle, from the history. */
  applied: AppliedDate;
  /** The heading takes the focus when the application arrives after a Try again. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}

/**
 * The header of the detail page: a link back to the board, the company avatar, the role with its
 * stage, the company and the Applied date, the stage select and Edit. Role and company are user
 * text, so they are rendered as text only.
 */
export function ApplicationHeader({
  application,
  applied,
  headingRef,
}: ApplicationHeaderProps) {
  const { id, company, role, status } = application;
  const stage = useStageChange(application);
  // Edit has one place per layout: the top row on mobile, the actions on desktop. The slots stay in place
  // (a null, not a removed element), so MoreActions keeps its state when the layout changes.
  const isDesktop = useIsDesktop();
  const subtitle =
    applied.kind === 'date' ? `${company} · Applied ${applied.label}` : company;

  return (
    <header className={styles.header}>
      <div className={styles.topRow}>
        <ButtonLink
          to={boardPathForStage(status)}
          variant="ghost"
          aria-label="Back to board"
          className={styles.back}
        >
          <ChevronLeft aria-hidden="true" size={16} />
          <span className={styles.backLabel}>Board</span>
        </ButtonLink>
        {isDesktop ? null : (
          <>
            <span className={styles.topTitle}>Application</span>
            <ButtonLink
              to={`/applications/${id}/edit`}
              variant="ghost"
              className={styles.topEdit}
            >
              Edit
            </ButtonLink>
          </>
        )}
      </div>
      <div className={styles.summary}>
        <CompanyAvatar
          company={company}
          logoKey={application.logoKey}
          className={styles.avatar}
        />
        <div className={styles.titles}>
          <div className={styles.titleRow}>
            <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
              {role}
            </h1>
            {/* Hidden on mobile with CSS: the stage is shown by the select there. */}
            <div className={styles.stageBadge}>
              <StatusBadge
                label={APPLICATION_STATUS_LABELS[status]}
                tone={APPLICATION_STATUS_TONES[status]}
              />
            </div>
          </div>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
        <div className={styles.actions}>
          <StageSelect
            status={status}
            announcement={stage.announcement}
            onChoose={stage.choose}
            onOpen={stage.clearAnnouncement}
          />
          {isDesktop ? (
            <ButtonLink to={`/applications/${id}/edit`} variant="secondary">
              Edit
            </ButtonLink>
          ) : null}
          <MoreActions application={application} />
        </div>
      </div>
    </header>
  );
}
