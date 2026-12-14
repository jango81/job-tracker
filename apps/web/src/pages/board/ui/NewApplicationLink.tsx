import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import type { ApplicationStatus } from '@/entities/application';
import { ButtonLink } from '@/shared/ui';
import styles from './NewApplicationLink.module.css';

export type NewApplicationLinkProps =
  /** The desktop button in the board header. */
  | { variant: 'header' }
  /** The mobile button over the bottom of the page. It opens the form in the stage on screen. */
  | { variant: 'floating'; stage: ApplicationStatus };

/** The link to the new-application form. Each layout shows exactly one of the two variants. */
export function NewApplicationLink(props: NewApplicationLinkProps) {
  if (props.variant === 'header') {
    return (
      <ButtonLink to="/applications/new" className={styles.header}>
        <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
        New application
      </ButtonLink>
    );
  }

  return (
    <Link
      to={`/applications/new?stage=${props.stage}`}
      aria-label="New application"
      className={styles.floating}
    >
      <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
      New
    </Link>
  );
}
