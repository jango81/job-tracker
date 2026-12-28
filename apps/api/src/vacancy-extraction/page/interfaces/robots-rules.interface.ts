/** Rules of one origin. */
export interface RobotsRules {
  /**
   * @param url - URL of the same origin.
   * @returns Whether the loader may read it.
   */
  isAllowed(url: URL): boolean;
}
