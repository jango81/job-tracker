import type { RequestListener } from 'node:http';
import { LocalServers } from './__fixtures__/local-servers.helper-spec.js';
import {
  LOOPBACK,
  LoopbackAsPublicPolicy,
} from './__fixtures__/loopback-as-public.policy.helper-spec.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { GuardedLookup } from './guarded-lookup.js';
import type { HostResolver } from './host-resolver.js';
import { PageUrlValidator } from './page-url.validator.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from './page.constants.js';
import { RobotsPolicy } from './robots-policy.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';

const DISALLOWED = new PageLoadError(PageFailureReason.ROBOTS_DISALLOWED);
const UNAVAILABLE = new PageLoadError(PageFailureReason.ROBOTS_UNAVAILABLE);

function answer(
  body: string,
  status = 200,
  headers: Record<string, string> = {},
): RequestListener {
  return (_request, response) => {
    response.writeHead(status, headers).end(body);
  };
}

describe('RobotsPolicy.startRead', () => {
  const resolve = vi.fn<HostResolver['resolve']>();
  let localServers: LocalServers;
  let caller: AbortController;

  beforeEach(() => {
    localServers = new LocalServers();
    caller = new AbortController();
    resolve.mockReset().mockResolvedValue([LOOPBACK]);
  });

  afterEach(() => localServers.closeAll());

  function createPolicy(allowedPorts: number[]): RobotsPolicy {
    const options = { ...DEFAULT_PAGE_LOADER_OPTIONS, allowedPorts };
    const addresses = new LoopbackAsPublicPolicy();
    return new RobotsPolicy(
      new GuardedHttpClient(
        new PageUrlValidator(addresses, options),
        new GuardedLookup({ resolve }, addresses),
        options,
      ),
      new RobotsTxtReducer(),
      options,
    );
  }

  /** Serves a `robots.txt` and asks whether `path` of the same site may be read. */
  async function check(listener: RequestListener, path = '/ad'): Promise<void> {
    const port = await localServers.serve(listener);
    await createPolicy([port])
      .startRead(caller.signal)
      .assertAllowed(new URL(`http://jobs.test:${port}${path}`));
  }

  describe('rules', () => {
    it.each([
      { label: 'an empty file', robotsTxt: '', path: '/ad' },
      {
        label: 'an empty Disallow',
        robotsTxt: 'User-agent: *\nDisallow:',
        path: '/ad',
      },
      {
        label: 'rules for another crawler',
        robotsTxt: 'User-agent: OtherBot\nDisallow: /',
        path: '/ad',
      },
      {
        label: 'its own group, which beats the group for everyone',
        robotsTxt:
          'User-agent: *\nDisallow: /\n\nUser-agent: jobTRACKER\nAllow: /',
        path: '/ad',
      },
      {
        label: 'a longer Allow',
        robotsTxt: 'User-agent: *\nDisallow: /jobs\nAllow: /jobs/public',
        path: '/jobs/public/1',
      },
      {
        label: 'a pattern anchored to the end',
        robotsTxt: 'User-agent: *\nDisallow: /ad$',
        path: '/ad/1',
      },
      {
        label: 'a query string that no rule matches',
        robotsTxt: 'User-agent: *\nDisallow: /*?session=',
        path: '/ad?id=1',
      },
      {
        label: 'an HTML page instead of rules',
        robotsTxt: '<!doctype html><title>Not found</title><p>Disallow: /</p>',
        path: '/ad',
      },
    ])('allows a URL for $label', async ({ robotsTxt, path }) => {
      await expect(check(answer(robotsTxt), path)).resolves.toBeUndefined();
    });

    it.each([
      {
        label: 'the group for everyone',
        robotsTxt: 'User-agent: *\nDisallow: /',
        path: '/ad',
      },
      {
        label: 'its own group, which beats the group for everyone',
        robotsTxt:
          'User-agent: JOBTRACKER\nDisallow: /\n\nUser-agent: *\nAllow: /',
        path: '/ad',
      },
      {
        label: 'a group shared with other crawlers',
        robotsTxt: 'User-agent: a\nUser-agent: JobTracker\nDisallow: /',
        path: '/ad',
      },
      {
        label: 'a longer Disallow',
        robotsTxt: 'User-agent: *\nAllow: /jobs\nDisallow: /jobs/private',
        path: '/jobs/private/1',
      },
      {
        label: 'a rule for the query string',
        robotsTxt: 'User-agent: *\nDisallow: /*?session=',
        path: '/ad?session=1',
      },
      {
        label: 'a file with a byte order mark',
        robotsTxt: '\uFEFFUser-agent: *\nDisallow: /',
        path: '/ad',
      },
    ])('refuses a URL by $label', async ({ robotsTxt, path }) => {
      await expect(check(answer(robotsTxt), path)).rejects.toEqual(DISALLOWED);
    });
  });

  describe('responses without rules', () => {
    it.each([400, 401, 403, 404, 410])(
      'allows everything for the status %i',
      async (status) => {
        await expect(
          check(answer('User-agent: *\nDisallow: /', status)),
        ).resolves.toBeUndefined();
      },
    );

    it.each([304, 429, 500, 503])(
      'refuses for the status %i',
      async (status) => {
        await expect(check(answer('', status))).rejects.toMatchObject({
          reason: PageFailureReason.ROBOTS_UNAVAILABLE,
          status,
        });
      },
    );

    it('refuses when robots.txt redirects too many times', async () => {
      await expect(
        check(answer('', 302, { Location: '/robots.txt' })),
      ).rejects.toEqual(UNAVAILABLE);
    });

    it('refuses when robots.txt redirects to an internal address', async () => {
      await expect(
        check((request, response) => {
          // The port of the server is allowed, so only the address can be refused.
          const target = `http://169.254.169.254:${request.socket.localPort}/`;
          answer('', 302, { Location: target })(request, response);
        }),
      ).rejects.toEqual(new PageLoadError(PageFailureReason.FORBIDDEN_ADDRESS));
    });

    it('refuses when the connection breaks', async () => {
      await expect(
        check((request) => request.socket.destroy()),
      ).rejects.toEqual(
        new PageLoadError(PageFailureReason.CONNECTION_FAILURE),
      );
    });

    it('refuses when the host has an internal address', async () => {
      resolve.mockResolvedValue(['10.0.0.1']);

      await expect(check(answer(''))).rejects.toEqual(
        new PageLoadError(PageFailureReason.FORBIDDEN_ADDRESS),
      );
    });

    it('refuses when robots.txt is larger than 512 KiB', async () => {
      await expect(check(answer('#'.repeat(512 * 1024 + 1)))).rejects.toEqual(
        UNAVAILABLE,
      );
    });

    it('reads a robots.txt of 512 KiB to the end', async () => {
      const rules = '\nUser-agent: *\nDisallow: /';

      await expect(
        check(answer('#'.repeat(512 * 1024 - rules.length) + rules)),
      ).rejects.toEqual(DISALLOWED);
    });
  });

  it('follows a redirect of robots.txt', async () => {
    await expect(
      check((request, response) => {
        const listener =
          request.url === '/robots.txt'
            ? answer('', 301, { Location: '/rules.txt' })
            : answer('User-agent: *\nDisallow: /');
        listener(request, response);
      }),
    ).rejects.toEqual(DISALLOWED);
  });

  it('asks each port of a host for its own rules', async () => {
    const openPort = await localServers.serve(answer(''));
    const closedPort = await localServers.serve(
      answer('User-agent: *\nDisallow: /'),
    );
    const session = createPolicy([openPort, closedPort]).startRead(
      caller.signal,
    );
    await session.assertAllowed(new URL(`http://jobs.test:${openPort}/`));

    await expect(
      session.assertAllowed(new URL(`http://jobs.test:${closedPort}/`)),
    ).rejects.toEqual(DISALLOWED);
  });

  it('loads robots.txt once per read and shares nothing between reads', async () => {
    const onRequest = vi.fn(answer(''));
    const port = await localServers.serve(onRequest);
    const policy = createPolicy([port]);
    const read = async (): Promise<void> => {
      const session = policy.startRead(caller.signal);
      await session.assertAllowed(new URL(`http://jobs.test:${port}/a`));
      await session.assertAllowed(new URL(`http://jobs.test:${port}/b`));
    };

    await Promise.all([read(), read()]);

    expect(onRequest).toHaveBeenCalledTimes(2);
  });

  it('aborts one read without affecting a concurrent one', async () => {
    const reason = new Error('client disconnected');
    const port = await localServers.serve((request, response) => {
      caller.abort(reason);
      answer('')(request, response);
    });
    const policy = createPolicy([port]);
    const url = new URL(`http://jobs.test:${port}/`);

    const aborted = policy.startRead(caller.signal).assertAllowed(url);
    const other = policy
      .startRead(new AbortController().signal)
      .assertAllowed(url);

    await expect(aborted).rejects.toBe(reason);
    await expect(other).resolves.toBeUndefined();
  });

  it.each(['/%zz', '/%E0%A4%A', '/%', '/\uD800', '/ad?q=%\uDC00'])(
    'applies rules with broken escapes to the path %j',
    async (path) => {
      await expect(
        check(
          answer('User-agent: *\nAllow: /%zz\nDisallow: /%E0%A4%A%$'),
          path,
        ),
      ).resolves.toBeUndefined();
    },
  );

  it('refuses a path with a broken escape that a rule names', async () => {
    await expect(
      check(answer('User-agent: *\nDisallow: /%zz'), '/%zz'),
    ).rejects.toEqual(DISALLOWED);
  });

  it('refuses when the rules are too expensive to match', async () => {
    const rules = `Disallow: /*${'%22'.repeat(20)}c\n`.repeat(6_000);

    await expect(check(answer(`User-agent: *\n${rules}`))).rejects.toEqual(
      UNAVAILABLE,
    );
  });

  describe('a large ordinary file', () => {
    const plain = Array.from(
      { length: 8_000 },
      (_, i) => `Disallow: /category-${i}/private/`,
    );
    const wildcard = Array.from(
      { length: 1_000 },
      (_, i) => `Disallow: /list-${i}/*?sort=`,
    );
    const robotsTxt = ['User-agent: *', ...plain, ...wildcard].join('\n');

    it('allows a URL that no rule matches', async () => {
      await expect(
        check(answer(robotsTxt), '/category-7999/ad'),
      ).resolves.toBeUndefined();
    });

    it('applies its last rule', async () => {
      await expect(
        check(answer(robotsTxt), '/list-999/ads?sort=new'),
      ).rejects.toEqual(DISALLOWED);
    });
  });

  // Without the reducer this file needs gigabytes of memory.
  it('survives thousands of agents above thousands of rules', async () => {
    const agents = Array.from(
      { length: 12_000 },
      (_, i) => `User-agent: a${i}`,
    );
    const rules = Array<string>(18_000).fill('Disallow: /q');

    await expect(
      check(answer([...agents, ...rules].join('\n'))),
    ).resolves.toBeUndefined();
  });
});
