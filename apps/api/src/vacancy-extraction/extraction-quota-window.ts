import { Injectable } from '@nestjs/common';
import { EXTRACTION_QUOTA_EXPIRY_GRACE_SECONDS } from './extraction-quota.constants.js';
import type { ExtractionQuotaDay } from './interfaces/extraction-quota-day.interface.js';

/** Length of a UTC day, in milliseconds. */
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
/** Length of a day written as `YYYY-MM-DD`, which is the ISO date part. */
const ISO_DAY_LENGTH = 10;
const MILLISECONDS_PER_SECOND = 1000;

/**
 * Maps instants to UTC quota days. A day starts at midnight UTC, its counters reset at
 * the next midnight and expire shortly after it.
 */
@Injectable()
export class ExtractionQuotaWindow {
  /**
   * The UTC day of the current instant.
   *
   * @returns The window of today.
   */
  current(): ExtractionQuotaDay {
    return this.forDay(new Date().toISOString().slice(0, ISO_DAY_LENGTH));
  }

  /**
   * The window of a given UTC day, for example the day a receipt was charged on.
   *
   * @param day - UTC day as `YYYY-MM-DD`.
   * @returns The reset time (next midnight UTC) and the expiry of the day's keys.
   */
  forDay(day: string): ExtractionQuotaDay {
    const nextMidnightMs = Date.parse(`${day}T00:00:00Z`) + ONE_DAY_MS;
    return {
      day,
      resetsAt: new Date(nextMidnightMs)
        .toISOString()
        .replace(/\.\d{3}Z$/, 'Z'),
      expiresAtUnix:
        Math.floor(nextMidnightMs / MILLISECONDS_PER_SECOND) +
        EXTRACTION_QUOTA_EXPIRY_GRACE_SECONDS,
    };
  }

  /**
   * Whole seconds from now until the day resets, rounded up, so a client never retries
   * before the reset.
   *
   * @param day - The window whose reset is awaited.
   * @returns At least 1, also when midnight passed after the window was taken.
   */
  secondsUntilReset(day: ExtractionQuotaDay): number {
    return this.secondsUntil(day.resetsAt);
  }

  /**
   * Whole seconds from now until a reset time, rounded up.
   *
   * @param resetsAt - Reset time as an ISO 8601 string, for example `2026-12-29T00:00:00Z`.
   * @returns At least 1, also when the reset time has already passed.
   */
  secondsUntil(resetsAt: string): number {
    return Math.max(
      1,
      Math.ceil((Date.parse(resetsAt) - Date.now()) / MILLISECONDS_PER_SECOND),
    );
  }
}
