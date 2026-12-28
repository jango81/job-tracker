import { Injectable } from '@nestjs/common';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { PAGE_LOADER_PRODUCT_TOKEN } from './page.constants.js';

/**
 * Most matching work one URL may cost. A plain rule costs one unit, so any number of them
 * that fits into the file is accepted. About 3000 rules with wildcards are accepted too.
 * Measured worst case: about 50 ms per URL.
 */
const MAX_MATCHING_WORK = 100_000;
/** Work of a rule with a wildcard: it may be tried at every position of the URL. */
const WILDCARD_RULE_WORK = 20;
/** Bytes of a wildcard pattern that add one unit, for patterns that almost match. */
const PATTERN_BYTES_PER_UNIT = 2;

/**
 * Reduces an untrusted `robots.txt` to the rules for this loader before `robots-parser`
 * reads it. The library stores every rule once per user agent of its group and tries every
 * rule on every URL, so without this a small hostile file could exhaust the memory or
 * block the event loop.
 */
@Injectable()
export class RobotsTxtReducer {
  /**
   * Picks the groups that name the loader, or the groups for everyone when there is none.
   * Groups with the same agent are merged (RFC 9309, section 2.2.1).
   *
   * @param robotsTxt - Untrusted content of `robots.txt`; it may be any text.
   * @returns One group with the rules that apply to the loader.
   * @throws PageLoadError with `PageFailureReason.ROBOTS_UNAVAILABLE` when the rules are
   * too expensive to match. Dropping some of them could allow a forbidden page.
   */
  reduce(robotsTxt: string): string {
    // Stays `null` without an own group: an own group without rules allows everything.
    let ownRules: string[] | null = null;
    const commonRules: string[] = [];
    let targets = new Set<string[]>();
    let hasRules = false;
    for (const line of robotsTxt.split(/[\r\n\v\f\u0085\u2028\u2029]/u)) {
      const [name, value] = this.readField(line);
      if (name === 'user-agent') {
        // An agent line after a rule starts a new group.
        if (hasRules) {
          targets = new Set();
          hasRules = false;
        }
        if (this.isOwnAgent(value)) {
          ownRules ??= [];
          targets.add(ownRules);
        } else if (value.startsWith('*')) {
          targets.add(commonRules);
        }
      } else if (name === 'allow' || name === 'disallow') {
        hasRules = true;
        // An empty pattern matches nothing.
        if (value !== '') {
          targets.forEach((rules) => rules.push(`${name}: ${value}`));
        }
      }
    }
    const rules = ownRules ?? commonRules;
    this.assertAffordable(rules);
    return [`user-agent: ${PAGE_LOADER_PRODUCT_TOKEN}`, ...rules].join('\n');
  }

  private assertAffordable(rules: readonly string[]): void {
    const work = rules.reduce((sum, rule) => sum + this.estimateWork(rule), 0);
    if (work > MAX_MATCHING_WORK) {
      throw new PageLoadError(PageFailureReason.ROBOTS_UNAVAILABLE);
    }
  }

  private estimateWork(rule: string): number {
    return rule.includes('*')
      ? WILDCARD_RULE_WORK + Buffer.byteLength(rule) / PATTERN_BYTES_PER_UNIT
      : 1;
  }

  private readField(line: string): [name: string, value: string] {
    const [content = ''] = line.split('#', 1);
    const colon = content.indexOf(':');
    return colon === -1
      ? ['', '']
      : [
          content.slice(0, colon).trim().toLowerCase(),
          content.slice(colon + 1).trim(),
        ];
  }

  private isOwnAgent(value: string): boolean {
    // A version may follow the name: `JobTracker/1.0`.
    const name = /^[\w-]+/.exec(value)?.[0] ?? '';
    return name.toLowerCase() === PAGE_LOADER_PRODUCT_TOKEN.toLowerCase();
  }
}
