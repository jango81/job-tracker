import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';

/** Reads the page behind a vacancy link. This class is also the injection token. */
export abstract class VacancyPageReader {
  /**
   * @param url - Untrusted link given by a user.
   * @param signal - Cancels the read.
   * @returns The untrusted content of the page.
   * @throws VacancyPageUnavailableException when the page cannot or may not be read, for any
   * reason.
   * @throws The abort reason of `signal`, unchanged, when it is aborted.
   */
  abstract read(url: string, signal: AbortSignal): Promise<VacancyPage>;
}
