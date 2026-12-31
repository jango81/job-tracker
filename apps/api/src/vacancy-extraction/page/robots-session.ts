import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { RobotsRules } from './interfaces/robots-rules.interface.js';

/**
 * Most origins of one session. A page read cannot meet more: its link and 3 redirects.
 * Without a cap, several reads in one session (logo URLs and their redirects) could keep
 * the rules of a dozen origins, tens of megabytes of `robots.txt`.
 */
const MAX_ORIGINS = 4;

/**
 * `robots.txt` checks of one page read. It remembers the rules of every origin it met, so
 * `RobotsPolicy` creates one per read and reads never share state.
 */
export class RobotsSession {
  private readonly rulesByOrigin = new Map<string, Promise<RobotsRules>>();

  /** @param loadRules - Loads the rules of an origin such as `https://example.com`. */
  constructor(
    private readonly loadRules: (origin: string) => Promise<RobotsRules>,
  ) {}

  /**
   * Checks one URL. The rules of its origin are loaded once per session.
   *
   * @param url - URL that is about to be requested.
   * @throws PageLoadError when the site does not allow it, its rules cannot be read, or
   * it is a new origin over the limit of 4; then nothing is loaded.
   */
  async assertAllowed(url: URL): Promise<void> {
    let rules = this.rulesByOrigin.get(url.origin);
    if (rules === undefined) {
      if (this.rulesByOrigin.size === MAX_ORIGINS) {
        throw new PageLoadError(PageFailureReason.ROBOTS_UNAVAILABLE);
      }
      rules = this.loadRules(url.origin);
      this.rulesByOrigin.set(url.origin, rules);
    }
    if (!(await rules).isAllowed(url)) {
      throw new PageLoadError(PageFailureReason.ROBOTS_DISALLOWED);
    }
  }
}
