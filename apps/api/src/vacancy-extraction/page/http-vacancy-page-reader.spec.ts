import { Logger } from '@nestjs/common';
import type { RequestListener } from 'node:http';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { VacancyPageUnavailableException } from '../exceptions/vacancy-page-unavailable.exception.js';
import { LocalServers } from './__fixtures__/local-servers.helper-spec.js';
import {
  LOOPBACK,
  LoopbackAsPublicPolicy,
} from './__fixtures__/loopback-as-public.policy.helper-spec.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { GuardedLookup } from './guarded-lookup.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import type { HostResolver } from './host-resolver.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { HttpVacancyPageReader } from './http-vacancy-page-reader.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { JobPostingReader } from './job-posting.reader.js';
import { PageDecoder } from './page-decoder.js';
import { PageUrlValidator } from './page-url.validator.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from './page.constants.js';
import { RobotsPolicy } from './robots-policy.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';
import { VacancyPageParser } from './vacancy-page-parser.js';

const PAGE_HTML = '<title>Tester</title><p>Secret page text</p>';
/** A posting whose employer logo is a relative link. */
const POSTING_HTML =
  '<script type="application/ld+json">{"@type":"JobPosting","title":"Tester","hiringOrganization":{"name":"Acme Oy","logo":"img/logo.png"}}</script>';

const servePage: RequestListener = (_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE_HTML);
};

const servePosting: RequestListener = (_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(POSTING_HTML);
};

const serveNotFound: RequestListener = (_request, response) => {
  response.writeHead(404).end();
};

const hang: RequestListener = () => undefined;

function serveRobots(rules: string): RequestListener {
  return (_request, response) => {
    response.end(`User-agent: *\n${rules}`);
  };
}

function redirectTo(location: string): RequestListener {
  return (_request, response) => {
    response.writeHead(302, { Location: location }).end();
  };
}

function createParser(): VacancyPageParser {
  const html = new HtmlContentExtractor(new HiddenElementDetector());
  return new VacancyPageParser(
    new PageDecoder(),
    html,
    new JobPostingReader(html),
  );
}

/** Own fields of an error, also non-enumerable ones, except the stack. */
function describeError(error: unknown): Record<string, unknown> {
  const { stack, ...fields } = Object.getOwnPropertyDescriptors(error);
  expect(stack).toBeDefined();
  return { prototype: Object.getPrototypeOf(error), ...fields };
}

describe('HttpVacancyPageReader.read', () => {
  const resolve = vi.fn<HostResolver['resolve']>();
  let localServers: LocalServers;
  let caller: AbortController;
  let info: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localServers = new LocalServers();
    caller = new AbortController();
    resolve.mockReset().mockResolvedValue([LOOPBACK]);
    info = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await localServers.closeAll();
  });

  function createReader(
    allowedPorts: number[],
    overrides: Partial<PageLoaderOptions> = {},
    parser = createParser(),
  ): HttpVacancyPageReader {
    const options = {
      ...DEFAULT_PAGE_LOADER_OPTIONS,
      allowedPorts,
      ...overrides,
    };
    const addresses = new LoopbackAsPublicPolicy();
    const client = new GuardedHttpClient(
      new PageUrlValidator(addresses, options),
      new GuardedLookup({ resolve }, addresses),
      options,
    );
    return new HttpVacancyPageReader(
      client,
      new RobotsPolicy(client, new RobotsTxtReducer(), options),
      new DeadlineRunner(),
      options,
      parser,
    );
  }

  /** Serves a site by path; a missing path answers 404. */
  function serveSite(
    routes: Record<string, RequestListener>,
    onRequest: (path: string) => void = () => undefined,
  ): Promise<number> {
    return localServers.serve((request, response) => {
      const path = request.url ?? '';
      onRequest(path);
      (routes[path] ?? serveNotFound)(request, response);
    });
  }

  describe('a readable page', () => {
    it('returns its content and logs nothing', async () => {
      const port = await serveSite({ '/ad': servePage });

      const page = await createReader([port]).read(
        `http://jobs.test:${port}/ad`,
        caller.signal,
      );

      expect(page).toEqual({
        title: 'Tester',
        siteName: null,
        text: 'Secret page text',
        jobPosting: null,
      });
      expect(info).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    it('asks robots.txt before the page, once for all hops of a site', async () => {
      const paths: string[] = [];
      const port = await serveSite(
        { '/old': redirectTo('/ad'), '/ad': servePage },
        (path) => paths.push(path),
      );

      await createReader([port]).read(
        `http://jobs.test:${port}/old`,
        caller.signal,
      );

      expect(paths).toEqual(['/robots.txt', '/old', '/ad']);
    });

    it('resolves a relative logo link against the address after a redirect', async () => {
      const port = await serveSite({
        '/old/ad': redirectTo('/jobs/ad'),
        '/jobs/ad': servePosting,
      });

      const page = await createReader([port]).read(
        `http://jobs.test:${port}/old/ad`,
        caller.signal,
      );

      expect(page.jobPosting?.logoLink).toBe(
        `http://jobs.test:${port}/jobs/img/logo.png`,
      );
    });

    it('does not log the logo link of a readable page', async () => {
      const port = await serveSite({ '/ad': servePosting });

      await createReader([port]).read(
        `http://jobs.test:${port}/ad`,
        caller.signal,
      );

      expect(info).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('robots.txt', () => {
    it('does not request a disallowed page', async () => {
      const paths: string[] = [];
      const port = await serveSite(
        { '/robots.txt': serveRobots('Disallow: /ad'), '/ad': servePage },
        (path) => paths.push(path),
      );

      await expect(
        createReader([port]).read(`http://jobs.test:${port}/ad`, caller.signal),
      ).rejects.toThrow(VacancyPageUnavailableException);
      expect(paths).toEqual(['/robots.txt']);
    });

    it('does not follow a redirect to a disallowed path of the same site', async () => {
      const paths: string[] = [];
      const port = await serveSite(
        {
          '/robots.txt': serveRobots('Disallow: /ad'),
          '/old': redirectTo('/ad'),
          '/ad': servePage,
        },
        (path) => paths.push(path),
      );

      await expect(
        createReader([port]).read(
          `http://jobs.test:${port}/old`,
          caller.signal,
        ),
      ).rejects.toThrow(VacancyPageUnavailableException);
      expect(paths).toEqual(['/robots.txt', '/old']);
    });

    it('does not follow a redirect to another site that disallows it', async () => {
      const otherPaths: string[] = [];
      const otherPort = await serveSite(
        { '/robots.txt': serveRobots('Disallow: /'), '/ad': servePage },
        (path) => otherPaths.push(path),
      );
      const port = await serveSite({
        '/old': redirectTo(`http://other.test:${otherPort}/ad`),
      });

      await expect(
        createReader([port, otherPort]).read(
          `http://jobs.test:${port}/old`,
          caller.signal,
        ),
      ).rejects.toThrow(VacancyPageUnavailableException);
      expect(otherPaths).toEqual(['/robots.txt']);
    });
  });

  describe('failures', () => {
    it('throws the same error for every reason', async () => {
      const port = await serveSite({
        '/robots.txt': serveRobots('Disallow: /private'),
        '/private': servePage,
        '/hang': hang,
      });
      resolve.mockImplementation((host) =>
        host === 'dead.test'
          ? Promise.reject(new Error('getaddrinfo ENOTFOUND dead.test'))
          : Promise.resolve([LOOPBACK]),
      );
      const reader = createReader([port]);
      // Only the hanging read is short, so a slow machine cannot turn the others into timeouts.
      const impatientReader = createReader([port], { deadlineMs: 300 });
      const fail = (url: string, by = reader) =>
        by.read(url, caller.signal).then(
          () => expect.unreachable(),
          (error: unknown) => describeError(error),
        );

      const errors = await Promise.all([
        fail(`http://10.0.0.1:${port}/`),
        fail(`http://dead.test:${port}/`),
        fail(`http://jobs.test:${port}/private`),
        fail(`http://jobs.test:${port}/missing`),
        fail(`http://jobs.test:${port}/hang`, impatientReader),
      ]);

      const expected = describeError(new VacancyPageUnavailableException());
      expect(Object.keys(expected)).toEqual([
        'prototype',
        'message',
        'detail',
        'name',
        'errorType',
      ]);
      expect(errors).toEqual(Array(5).fill(expected));
      expect(info.mock.calls.concat(warn.mock.calls).flat()).toEqual(
        expect.arrayContaining(
          [
            'forbidden-address',
            'dns-failure',
            'robots-disallowed',
            'bad-status',
            'timeout',
          ].map((reason) => expect.objectContaining({ reason }) as unknown),
        ),
      );
    });

    it('refuses a page that is nested too deep', async () => {
      const port = await serveSite({
        '/ad': (_request, response) => {
          response.writeHead(200, { 'Content-Type': 'text/html' });
          response.end('<div>'.repeat(1000));
        },
      });

      await expect(
        createReader([port]).read(`http://jobs.test:${port}/ad`, caller.signal),
      ).rejects.toThrow(VacancyPageUnavailableException);
    });

    it('counts robots.txt and the page against one time limit', async () => {
      const delay = 200;
      const slowly =
        (listener: RequestListener): RequestListener =>
        (request, response) => {
          setTimeout(() => listener(request, response), delay);
        };
      const port = await serveSite({
        '/robots.txt': slowly(serveNotFound),
        '/ad': slowly(servePage),
      });

      // Each request alone is within the limit.
      await expect(
        createReader([port], { deadlineMs: 300 }).read(
          `http://jobs.test:${port}/ad`,
          caller.signal,
        ),
      ).rejects.toThrow(VacancyPageUnavailableException);
      expect(info).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ reason: 'timeout' }),
      );
    });

    it('does not hide an unexpected error', async () => {
      const bug = new TypeError('bug in the parser');
      const parser = createParser();
      vi.spyOn(parser, 'parse').mockImplementation(() => {
        throw bug;
      });
      const port = await serveSite({ '/ad': servePage });

      await expect(
        createReader([port], {}, parser).read(
          `http://jobs.test:${port}/ad`,
          caller.signal,
        ),
      ).rejects.toBe(bug);
    });
  });

  describe('log', () => {
    it('names the reason, the status and the requested host only', async () => {
      const port = await serveSite({});

      await expect(
        createReader([port]).read(
          `http://jobs.test:${port}/ad/jane?token=1#part`,
          caller.signal,
        ),
      ).rejects.toThrow(VacancyPageUnavailableException);

      expect(info).toHaveBeenCalledExactlyOnceWith({
        msg: 'vacancy page not read',
        host: `jobs.test:${port}`,
        reason: 'bad-status',
        status: 404,
      });
    });

    it('keeps the requested host when a redirect target fails', async () => {
      const port = await serveSite({
        '/old': redirectTo('http://169.254.169.254:80/latest'),
      });

      await expect(
        createReader([port, 80]).read(
          `http://jobs.test:${port}/old`,
          caller.signal,
        ),
      ).rejects.toThrow(VacancyPageUnavailableException);

      expect(warn).toHaveBeenCalledExactlyOnceWith({
        msg: 'vacancy page not read',
        host: `jobs.test:${port}`,
        reason: 'forbidden-address',
        status: undefined,
      });
    });

    it.each([
      { url: 'http://jane:secret@jobs.test/ad', host: 'jobs.test' },
      { url: 'not a link', host: null },
      { url: 'mailto:jane@jobs.test', host: null },
      { url: '', host: null },
    ])(
      'logs the host $host for the invalid link "$url"',
      async ({ url, host }) => {
        await expect(
          createReader([80]).read(url, caller.signal),
        ).rejects.toThrow(VacancyPageUnavailableException);

        expect(info).toHaveBeenCalledExactlyOnceWith({
          msg: 'vacancy page not read',
          host,
          reason: 'invalid-url',
          status: undefined,
        });
      },
    );
  });

  describe('cancellation by the caller', () => {
    const reason = new Error('client disconnected');

    it.each(['/robots.txt', '/ad'])(
      'rethrows the abort reason during %s and logs nothing',
      async (abortAt) => {
        const port = await serveSite({ '/ad': hang }, (path) => {
          if (path === abortAt) {
            caller.abort(reason);
          }
        });

        await expect(
          createReader([port]).read(
            `http://jobs.test:${port}/ad`,
            caller.signal,
          ),
        ).rejects.toBe(reason);
        expect(info).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
      },
    );

    it('rethrows the abort reason when it comes during parsing', async () => {
      const parser = createParser();
      vi.spyOn(parser, 'parse').mockImplementation(() => {
        caller.abort(reason);
        return { title: null, siteName: null, text: '', jobPosting: null };
      });
      const port = await serveSite({ '/ad': servePage });

      await expect(
        createReader([port], {}, parser).read(
          `http://jobs.test:${port}/ad`,
          caller.signal,
        ),
      ).rejects.toBe(reason);
    });
  });

  describe('time limit', () => {
    const PAGE_DEADLINE_MS = 10_000;

    afterEach(() => {
      vi.useRealTimers();
    });

    it('fails with reason timeout at the 10 s page limit, and is still pending before it', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      resolve.mockReturnValue(new Promise<string[]>(() => undefined));
      const read = createReader([80]).read('http://jobs.test/', caller.signal);
      const settled = vi.fn();
      read.then(settled, settled);

      await vi.advanceTimersByTimeAsync(PAGE_DEADLINE_MS - 1);
      expect(settled).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await expect(read).rejects.toBeInstanceOf(
        VacancyPageUnavailableException,
      );
      expect(info.mock.calls.concat(warn.mock.calls).flat()).toContainEqual(
        expect.objectContaining({ reason: PageFailureReason.TIMEOUT }),
      );
    });
  });
});
