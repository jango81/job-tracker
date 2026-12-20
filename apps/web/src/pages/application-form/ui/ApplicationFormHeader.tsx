import { X } from 'lucide-react';
import { useIsDesktop } from '@/shared/lib';
import { ButtonLink } from '@/shared/ui';
import styles from './ApplicationFormHeader.module.css';

export type ApplicationFormMode = 'create' | 'edit';

const TITLES: Record<ApplicationFormMode, string> = {
  create: 'New application',
  edit: 'Edit application',
};

export interface ApplicationFormHeaderProps {
  mode: ApplicationFormMode;
  /** Where Close and Cancel go: the board, on the stage the form was opened for. */
  exitTo: string;
}

/**
 * The title row of the form page. Desktop shows the title, the required-fields note and a Close
 * icon; mobile shows a row with Cancel and the centered title, and no Close.
 */
export function ApplicationFormHeader({
  mode,
  exitTo,
}: ApplicationFormHeaderProps) {
  const isDesktop = useIsDesktop();
  const title = TITLES[mode];

  if (!isDesktop) {
    return (
      <header className={styles.mobileHeader}>
        <ButtonLink to={exitTo} variant="ghost" className={styles.mobileCancel}>
          Cancel
        </ButtonLink>
        <h1 className={styles.mobileTitle}>{title}</h1>
        <span className={styles.mobileSpacer} aria-hidden="true" />
      </header>
    );
  }

  return (
    <header className={styles.desktopHeader}>
      <div className={styles.heading}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>Fields marked * are required.</p>
      </div>
      <ButtonLink
        to={exitTo}
        variant="ghost"
        aria-label="Close"
        className={styles.close}
      >
        <X size={18} aria-hidden="true" />
      </ButtonLink>
    </header>
  );
}
