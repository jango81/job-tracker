import type { LogoResult } from '../enums/logo-result.enum.js';
import type { VacancyLogo } from './vacancy-logo.interface.js';

/** The outcome of storing a loaded logo as a draft. */
export interface StagedLogo {
  /** The log result of the logo step. */
  readonly result: LogoResult;

  /** The stored logo, present only when `result` is `ready`. */
  readonly logo: VacancyLogo | null;
}
