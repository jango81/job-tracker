import { Clock, Gauge, TriangleAlert } from 'lucide-react';
import type { ExtractionQuota } from '@/entities/application';
import { FEW_ATTEMPTS, quotaText } from '../model/quota-text';
import styles from './AutofillQuota.module.css';

export interface AutofillQuotaProps {
  id: string;
  quota: ExtractionQuota;
}

/**
 * The attempts left today. It is not a live region on purpose: the result of an autofill is the
 * only announcement.
 */
export function AutofillQuota({ id, quota }: AutofillQuotaProps) {
  const { remaining } = quota;
  const level =
    remaining === 0 ? 'none' : remaining <= FEW_ATTEMPTS ? 'few' : 'normal';
  const Icon = { none: Clock, few: TriangleAlert, normal: Gauge }[level];

  return (
    <span id={id} className={styles.quota} data-level={level}>
      <Icon className={styles.icon} size={14} aria-hidden="true" />
      <span>{quotaText(remaining, quota)}</span>
    </span>
  );
}
