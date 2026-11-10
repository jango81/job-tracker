import { Calendar, CalendarOff, CircleAlert, Clock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { NextStepTone } from '@/shared/lib';
import styles from './DateChip.module.css';

export type DateChipProps = {
  tone: NextStepTone;
  /** Ready-made text, for example "Overdue · Nov 6". */
  label: string;
};

// A different icon per tone, so the tone never relies on color alone.
const TONE_ICONS: Record<NextStepTone, LucideIcon> = {
  overdue: CircleAlert,
  soon: Clock,
  later: Calendar,
  none: CalendarOff,
};

export function DateChip({ tone, label }: DateChipProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <span className={styles.chip} data-tone={tone}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      {label}
    </span>
  );
}
