import type { ExtractionQuota } from '@/entities/application';
import { formatResetTime } from './reset-time';

/** The counter next to the link field warns when this many attempts or fewer are left. */
export const FEW_ATTEMPTS = 5;

export function quotaText(remaining: number, quota: ExtractionQuota): string {
  if (remaining === 0) {
    return `No autofills left today. Resets at ${formatResetTime(quota.resetsAt)}.`;
  }
  const left = `${remaining} of ${quota.limit} autofills left today`;
  return remaining <= FEW_ATTEMPTS ? `Only ${left}` : left;
}
