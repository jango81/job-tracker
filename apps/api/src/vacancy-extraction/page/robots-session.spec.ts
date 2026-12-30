import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { RobotsRules } from './interfaces/robots-rules.interface.js';
import { RobotsSession } from './robots-session.js';

describe('RobotsSession.assertAllowed', () => {
  const loadRules = vi.fn<(origin: string) => Promise<RobotsRules>>();

  beforeEach(() => {
    loadRules.mockReset().mockResolvedValue({
      isAllowed: (url) => !url.pathname.startsWith('/private'),
    });
  });

  it('loads the rules of an origin once', async () => {
    const session = new RobotsSession(loadRules);

    await session.assertAllowed(new URL('https://jobs.test/a'));
    await session.assertAllowed(new URL('https://jobs.test:443/b?c=1'));

    expect(loadRules).toHaveBeenCalledExactlyOnceWith('https://jobs.test');
  });

  it('treats another protocol, port or host as another origin', async () => {
    const session = new RobotsSession(loadRules);

    await session.assertAllowed(new URL('https://jobs.test/'));
    await session.assertAllowed(new URL('http://jobs.test/'));
    await session.assertAllowed(new URL('https://jobs.test:80/'));
    await session.assertAllowed(new URL('https://www.jobs.test/'));

    expect(loadRules.mock.calls.flat()).toEqual([
      'https://jobs.test',
      'http://jobs.test',
      'https://jobs.test:80',
      'https://www.jobs.test',
    ]);
  });

  it('refuses a URL that the rules do not allow', async () => {
    const session = new RobotsSession(loadRules);

    await expect(
      session.assertAllowed(new URL('https://jobs.test/private/1')),
    ).rejects.toEqual(new PageLoadError(PageFailureReason.ROBOTS_DISALLOWED));
  });

  it('checks every URL of an origin, not only the first', async () => {
    const session = new RobotsSession(loadRules);
    await session.assertAllowed(new URL('https://jobs.test/ad'));

    await expect(
      session.assertAllowed(new URL('https://jobs.test/private/1')),
    ).rejects.toThrow(PageLoadError);
  });

  it('refuses a fifth origin without loading it, and still answers known ones', async () => {
    const session = new RobotsSession(loadRules);
    for (const host of ['a', 'b', 'c', 'd']) {
      await session.assertAllowed(new URL(`https://${host}.test/`));
    }

    await expect(
      session.assertAllowed(new URL('https://e.test/')),
    ).rejects.toEqual(new PageLoadError(PageFailureReason.ROBOTS_UNAVAILABLE));
    await expect(
      session.assertAllowed(new URL('https://a.test/again')),
    ).resolves.toBeUndefined();
    expect(loadRules).toHaveBeenCalledTimes(4);
  });
});
