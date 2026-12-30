import type { LogoLogResult } from '../enums/logo-log-result.enum.js';

/** What the logo step gives back. A logo problem is a result here, never an error. */
export interface VacancyLogoOutcome {
  /** Object key of the stored and claimed logo, or `null`. */
  readonly key: string | null;

  /** What happened, for the log. */
  readonly result: LogoLogResult;
}
