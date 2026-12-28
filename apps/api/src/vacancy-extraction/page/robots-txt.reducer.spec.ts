import { RobotsTxtReducer } from './robots-txt.reducer.js';

describe('RobotsTxtReducer.reduce', () => {
  const reducer = new RobotsTxtReducer();

  it('keeps only agents and rules', () => {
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
      'user-agent: *\ndisallow: /private?a=b:c\nallow: /',
    );
  });

  it.each(['JobTracker', 'jobtracker', 'JOBTRACKER/2.0', 'JobTracker (bot)'])(
    'recognizes the loader in "%s"',
    (agent) => {
      expect(reducer.reduce(`User-agent: ${agent}`)).toBe(
        'user-agent: JobTracker',
      );
    },
  );

  it.each(['Job', 'JobTrackerPro', 'JobTracker-News', 'My JobTracker', ''])(
    'does not mistake "%s" for the loader',
    (agent) => {
      expect(reducer.reduce(`User-agent: ${agent}`)).toBe('user-agent: other');
    },
  );

  it('names each agent of a group once', () => {
    const agents = ['*', 'a', 'JobTracker', '*', 'b', 'jobtracker'];

    expect(
      reducer.reduce(
        `${agents.map((agent) => `User-agent: ${agent}`).join('\nCrawl-delay: 1\n')}\nDisallow: /`,
      ),
    ).toBe(
      'user-agent: *\nuser-agent: other\nuser-agent: JobTracker\ndisallow: /',
    );
  });

  it('starts a new group at an agent line after a rule', () => {
    expect(
      reducer.reduce(
        'User-agent: *\nDisallow:\nUser-agent: a\nDisallow: /a\nUser-agent: *\nDisallow: /b',
      ),
    ).toBe(
      'user-agent: *\ndisallow: \nuser-agent: other\ndisallow: /a\nuser-agent: *\ndisallow: /b',
    );
  });
});
