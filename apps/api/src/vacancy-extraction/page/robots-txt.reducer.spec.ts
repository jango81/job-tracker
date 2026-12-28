import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';

const OWN_GROUP = 'user-agent: JobTracker';

describe('RobotsTxtReducer.reduce', () => {
  const reducer = new RobotsTxtReducer();

  it('keeps only the rules of the group for everyone', () => {
    const robotsTxt = [
      '# Welcome',
      'User-Agent: * # everyone',
      'Crawl-delay: 5',
      ' DISALLOW : /private?a=b:c # secret',
      'Allow:/',
      'Sitemap: https://jobs.test/sitemap.xml',
      'nonsense',
    ].join('\r\n');

    expect(reducer.reduce(robotsTxt)).toBe(
      `${OWN_GROUP}\ndisallow: /private?a=b:c\nallow: /`,
    );
  });

  it.each(['JobTracker', 'jobtracker', 'JOBTRACKER/2.0', 'JobTracker (bot)'])(
    'recognizes the loader in "%s"',
    (agent) => {
      expect(reducer.reduce(`User-agent: ${agent}\nDisallow: /own`)).toBe(
        `${OWN_GROUP}\ndisallow: /own`,
      );
    },
  );

  it.each(['Job', 'JobTrackerPro', 'JobTracker-News', 'My JobTracker', ''])(
    'does not mistake "%s" for the loader',
    (agent) => {
      expect(reducer.reduce(`User-agent: ${agent}\nDisallow: /other`)).toBe(
        OWN_GROUP,
      );
    },
  );

  it('uses only its own group when there is one', () => {
    expect(
      reducer.reduce(
        'User-agent: *\nDisallow: /a\nUser-agent: JobTracker\nDisallow: /own\nUser-agent: *\nDisallow: /b',
      ),
    ).toBe(`${OWN_GROUP}\ndisallow: /own`);
  });

  it.each([
    {
      agent: 'JobTracker',
      expected: `${OWN_GROUP}\ndisallow: /a\nallow: /c`,
    },
    { agent: '*', expected: `${OWN_GROUP}\ndisallow: /a\nallow: /c` },
  ])('merges several groups for $agent', ({ agent, expected }) => {
    expect(
      reducer.reduce(
        `User-agent: ${agent}\nDisallow: /a\nUser-agent: x\nDisallow: /b\nUser-agent: ${agent}\nAllow: /c`,
      ),
    ).toBe(expected);
  });

  it.each([
    { label: 'an empty Disallow', group: 'User-agent: JobTracker\nDisallow:' },
    { label: 'no rules', group: 'User-agent: JobTracker' },
  ])(
    'prefers its own group with $label to the group for everyone',
    ({ group }) => {
      expect(reducer.reduce(`User-agent: *\nDisallow: /\n\n${group}`)).toBe(
        OWN_GROUP,
      );
    },
  );

  it('gives the rules of a group to each of its agents once', () => {
    const agents = ['*', 'a', 'JobTracker', 'b', 'jobtracker']
      .map((agent) => `User-agent: ${agent}`)
      .join('\nCrawl-delay: 1\n');

    expect(reducer.reduce(`${agents}\nDisallow: /`)).toBe(
      `${OWN_GROUP}\ndisallow: /`,
    );
  });

  it('starts a new group after an empty rule', () => {
    expect(
      reducer.reduce(
        'User-agent: *\nDisallow:\nUser-agent: a\nDisallow: /other',
      ),
    ).toBe(OWN_GROUP);
  });

  describe('matching work', () => {
    const TOO_EXPENSIVE = new PageLoadError(
      PageFailureReason.ROBOTS_UNAVAILABLE,
    );

    it.each([
      { label: 'many short patterns', pattern: '/*a', count: 30_000 },
      {
        label: 'long patterns that almost match',
        pattern: `/*${'%22'.repeat(100)}c`,
        count: 1_600,
      },
      {
        label: 'patterns of wildcards',
        pattern: `/${'a*'.repeat(150)}c`,
        count: 1_600,
      },
      {
        label: 'one huge pattern',
        pattern: `/*${'%22'.repeat(150_000)}`,
        count: 1,
      },
    ])('refuses $label', ({ pattern, count }) => {
      const rules = `Disallow: ${pattern}\n`.repeat(count);

      expect(() => reducer.reduce(`User-agent: *\n${rules}`)).toThrow(
        TOO_EXPENSIVE,
      );
    });

    it('ignores the cost of groups for other crawlers', () => {
      const rules = 'Disallow: /*a\n'.repeat(30_000);

      expect(
        reducer.reduce(
          `User-agent: a\n${rules}User-agent: *\nDisallow: /private`,
        ),
      ).toBe(`${OWN_GROUP}\ndisallow: /private`);
    });
  });
});
