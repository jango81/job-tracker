import {
  Ban,
  CalendarX,
  Check,
  CircleAlert,
  Clock,
  Lock,
  type LucideIcon,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/shared/ui';
import { AUTOFILL_MESSAGES, NOT_USED_NOTE } from '../model/autofill-copy';
import type { AutofillMessageKind } from '../model/autofill-failure';
import styles from './AutofillStatus.module.css';

const ICONS: Record<AutofillMessageKind | 'unavailableToday', LucideIcon> = {
  unreadable: Lock,
  noSingleAd: CalendarX,
  tooMany: Clock,
  failed: CircleAlert,
  offline: WifiOff,
  unavailableToday: Ban,
};

export interface AutofillMessageBlockProps {
  icon: AutofillMessageKind | 'unavailableToday';
  title: string;
  text: string;
  /** Show "This didn't use an autofill." */
  free?: boolean;
  onRetry?: () => void;
}

/** Why autofill gave nothing. It is calm on purpose: it is not a form error. */
export function AutofillMessageBlock({
  icon,
  title,
  text,
  free = false,
  onRetry,
}: AutofillMessageBlockProps) {
  const Icon = ICONS[icon];
  const canRetry =
    icon !== 'unavailableToday' && AUTOFILL_MESSAGES[icon].canRetry;

  return (
    <div className={styles.message}>
      <Icon className={styles.messageIcon} size={20} aria-hidden="true" />
      <div className={styles.body}>
        <strong>{title}</strong>
        <span className={styles.messageText}>{text}</span>
        {free ? (
          <span className={styles.note}>
            <Check size={14} aria-hidden="true" />
            {NOT_USED_NOTE}
          </span>
        ) : null}
      </div>
      {canRetry && onRetry ? (
        <Button variant="ghost" className={styles.action} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
