import { X } from 'lucide-react';
import { useIsDesktop } from '@/shared/lib';
import { ButtonLink } from '@/shared/ui';
import { ApplicationFormLayout } from './ApplicationFormLayout';
import styles from './ApplicationForm.module.css';

export type ApplicationFormMode = 'create' | 'edit';

const TITLES: Record<ApplicationFormMode, string> = {
  create: 'New application',
  edit: 'Edit application',
};

export interface ApplicationFormProps {
  mode: ApplicationFormMode;
  /** Where Close and Cancel go: the board, on the stage the form was opened for. */
  exitTo: string;
}

/**
 * The header and the footer of the application form. Desktop shows the title, the required-fields
 * note, a Close icon and a Cancel button; mobile shows a header row with Cancel and the centered
 * title, and no Close.
 */
export function ApplicationForm({ mode, exitTo }: ApplicationFormProps) {
  const isDesktop = useIsDesktop();
  const title = TITLES[mode];

  if (!isDesktop) {
    return (
      <ApplicationFormLayout>
        <header className={styles.mobileHeader}>
          <ButtonLink
            to={exitTo}
            variant="ghost"
            className={styles.mobileCancel}
          >
            Cancel
          </ButtonLink>
          <h1 className={styles.mobileTitle}>{title}</h1>
          <span className={styles.mobileSpacer} aria-hidden="true" />
        </header>
      </ApplicationFormLayout>
    );
  }

  return (
    <ApplicationFormLayout>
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
      <div className={styles.footer}>
        <ButtonLink to={exitTo} variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </ApplicationFormLayout>
  );
}
