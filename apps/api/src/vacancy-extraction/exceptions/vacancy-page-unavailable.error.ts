/**
 * The vacancy page could not be read. It says nothing about the reason on purpose: a
 * different answer for an internal address and for a dead link would let a user scan the
 * internal network. The reason is only in the log of the page reader.
 */
export class VacancyPageUnavailableError extends Error {
  override readonly name = 'VacancyPageUnavailableError';

  constructor() {
    super('vacancy page is unavailable');
  }
}
