import { Injectable } from '@nestjs/common';
import { PAGE_LOADER_PRODUCT_TOKEN } from './page.constants.js';

const ANY_AGENT = '*';
/** Stands for every other crawler; its rules never apply to the loader. */
const OTHER_AGENT = 'other';

/**
 * Rewrites an untrusted `robots.txt` before `robots-parser` reads it. The library stores
 * every rule once per user agent of its group, so a small file with thousands of agents
 * above thousands of rules would use gigabytes of memory and crash the process. Here all
 * foreign agents become one, and a group names each agent once, so a rule is stored at
 * most three times.
 */
@Injectable()
export class RobotsTxtReducer {
  /**
   * @param robotsTxt - Untrusted content of `robots.txt`; it may be any text.
   * @returns Only the `User-agent`, `Allow` and `Disallow` lines, with the same meaning
   * for this loader.
   */
  reduce(robotsTxt: string): string {
    const lines: string[] = [];
    const groupAgents = new Set<string>();
    let hasRules = false;
    for (const line of robotsTxt.split(/[\r\n\v\f\u0085\u2028\u2029]/u)) {
      const [name, value] = this.readField(line);
      if (name === 'allow' || name === 'disallow') {
        hasRules = true;
        lines.push(`${name}: ${value}`);
      } else if (name === 'user-agent') {
        // An agent line after a rule starts a new group.
        if (hasRules) {
          groupAgents.clear();
          hasRules = false;
        }
        const agent = this.readAgent(value);
        if (!groupAgents.has(agent)) {
          groupAgents.add(agent);
          lines.push(`user-agent: ${agent}`);
        }
      }
    }
    return lines.join('\n');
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

  private readAgent(value: string): string {
    if (value.startsWith(ANY_AGENT)) {
      return ANY_AGENT;
    }
    // A version may follow the name: `JobTracker/1.0`.
    const name = /^[\w-]+/.exec(value)?.[0] ?? '';
    return name.toLowerCase() === PAGE_LOADER_PRODUCT_TOKEN.toLowerCase()
      ? PAGE_LOADER_PRODUCT_TOKEN
      : OTHER_AGENT;
  }
}
