import { Logger } from '@nestjs/common';
import { ClientDisconnectedError } from '@/common/cancellation/client-disconnected.error.js';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LogoStorageErrorReason } from '@/logos/enums/logo-storage-error-reason.enum.js';
import type { LogoClaims } from '@/logos/logo-claims.js';
import { LogoStorageError } from '@/logos/logo-storage.error.js';
import {
  buildPageImage,
  buildVacancyPage,
} from '../../../test/builders/vacancy-page.builder.js';
import {
  FAKE_LOGO,
  FakeLogoImageLoader,
} from '../../../test/doubles/fake-logo-image-loader.js';
import { FakeLogoStorage } from '../../../test/doubles/fake-logo-storage.js';
import { PageReadLimiter } from '../page-read-limiter.js';
import { TextNormalizer } from '../text-normalizer.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { CompanyNameMatcher } from './company-name.matcher.js';
import type { LogoImage } from '@/logos/interfaces/logo-image.interface.js';
import { LogoCandidateFinder } from './logo-candidate.finder.js';
import type { LogoImageLoader } from './logo-image-loader.js';
import { VacancyLogoService } from './vacancy-logo.service.js';

const USER_ID = 'user-1';
const COMPANY = 'Acme Oy';
const LOGO_URL = 'https://jobs.test/acme-logo.png';
const PAGE = buildVacancyPage({
  images: [buildPageImage({ src: '/acme-logo.png' })],
});
/** SHA-256 of the bytes of `FAKE_LOGO`, as the fake storage computes it. */
const KEY = expect.stringMatching(/^[0-9a-f]{64}$/) as string;
const FAILED = { key: null, result: 'failed' };
const HANGING = new Promise<never>(() => undefined);

describe('VacancyLogoService.attach', () => {
  let storage: FakeLogoStorage;
  let finder: LogoCandidateFinder;
  let loader: FakeLogoImageLoader;
  let claim: ReturnType<typeof vi.fn<LogoClaims['add']>>;
  let limiter: PageReadLimiter;
  let service: VacancyLogoService;
  let client: AbortController;
  let warn: ReturnType<typeof vi.spyOn>;
  let logs: ReturnType<typeof vi.spyOn>[];

  function attach() {
    return service.attach(USER_ID, PAGE, COMPANY, client.signal);
  }

  /** Takes page-read slots, and places in the queue, with reads that never end. */
  function occupy(reads: number): void {
    for (let index = 0; index < reads; index += 1) {
      void limiter.run(new AbortController().signal, () => HANGING);
    }
  }

  function expectWarning(fields: Record<string, unknown>): void {
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      msg: 'logo not stored',
      userId: USER_ID,
      ...fields,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    logs = (['log', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
    warn = logs[1];
    storage = new FakeLogoStorage();
    const normalizer = new TextNormalizer();
    finder = new LogoCandidateFinder(
      new CompanyNameMatcher(normalizer),
      normalizer,
    );
    loader = new FakeLogoImageLoader();
    claim = vi.fn<LogoClaims['add']>().mockResolvedValue(true);
    limiter = new PageReadLimiter();
    client = new AbortController();
    service = new VacancyLogoService(
      storage,
      finder,
      loader as unknown as LogoImageLoader,
      { add: claim } as unknown as LogoClaims,
      limiter,
      new DeadlineRunner(),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stores the loaded image, claims its key for the user and returns it', async () => {
    const outcome = await attach();

    expect(outcome).toEqual({ key: KEY, result: 'stored' });
    expect(storage.stored).toEqual([FAKE_LOGO]);
    expect(claim).toHaveBeenCalledExactlyOnceWith(USER_ID, outcome.key);
    expect(warn).not.toHaveBeenCalled();
  });

  it('does nothing at all when storage is off', async () => {
    vi.spyOn(storage, 'isConfigured').mockReturnValue(false);
    const find = vi.spyOn(finder, 'find');
    const load = vi.spyOn(loader, 'loadFirst');
    const store = vi.spyOn(storage, 'store');

    const outcome = await attach();

    expect(outcome).toEqual({ key: null, result: 'off' });
    expect(find).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });

  it('returns none, without a download, when the page has no candidate', async () => {
    const load = vi.spyOn(loader, 'loadFirst');

    const outcome = await service.attach(
      USER_ID,
      buildVacancyPage(),
      COMPANY,
      client.signal,
    );

    expect(outcome).toEqual({ key: null, result: 'none' });
    expect(load).not.toHaveBeenCalled();
  });

  it('returns refused when no candidate gives an acceptable image', async () => {
    vi.spyOn(loader, 'loadFirst').mockResolvedValue(undefined);

    const outcome = await attach();

    expect(outcome).toEqual({ key: null, result: 'refused' });
    expect(storage.stored).toEqual([]);
    expect(claim).not.toHaveBeenCalled();
  });

  it('gives the loader only different web links, so data: URLs and duplicates use no try', async () => {
    const load = vi.spyOn(loader, 'loadFirst');
    const sources = [
      'data:image/png;base64,AAAA',
      'data:image/png;base64,BBBB',
      '/bad-logo.png',
      '/bad-logo.png',
      '/bad-logo.png#again',
      '/good-logo.png',
    ];
    const page = buildVacancyPage({
      images: sources.map((src) => buildPageImage({ src, alt: 'Acme logo' })),
    });

    await service.attach(USER_ID, page, COMPANY, client.signal);

    expect(load.mock.calls[0]?.[0]).toEqual([
      'https://jobs.test/bad-logo.png',
      'https://jobs.test/good-logo.png',
    ]);
  });

  it('fails with the safe storage fields when the storage is down', async () => {
    storage.failWith(
      new LogoStorageError(
        LogoStorageErrorReason.REQUEST_FAILED,
        undefined,
        'ECONNREFUSED',
      ),
    );

    const outcome = await attach();

    expect(outcome).toEqual(FAILED);
    expect(claim).not.toHaveBeenCalled();
    expectWarning({ reason: 'request-failed', code: 'ECONNREFUSED' });
  });

  it('fails without its own warning when the claim is not written', async () => {
    claim.mockResolvedValue(false);

    const outcome = await attach();

    expect(outcome).toEqual(FAILED);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives up after 5 s on a download that ignores its signal, and stores nothing later', async () => {
    let finish!: (image: LogoImage) => void;
    let received: AbortSignal | undefined;
    vi.spyOn(loader, 'loadFirst').mockImplementation((_urls, signal) => {
      received = signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const pending = attach();

    await vi.advanceTimersByTimeAsync(VACANCY_EXTRACTION_LIMITS.logoTimeoutMs);
    const outcome = await pending;
    finish(FAKE_LOGO);
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toEqual(FAILED);
    expect(received?.aborted).toBe(true);
    expect(storage.stored).toEqual([]);
    expect(claim).not.toHaveBeenCalled();
    expectWarning({ reason: 'timeout' });
  });

  it('gives up after 5 s on an upload that ignores its signal, and writes no claim later', async () => {
    let finish!: (key: string) => void;
    let received: AbortSignal | undefined;
    vi.spyOn(storage, 'store').mockImplementation((_image, signal) => {
      received = signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const pending = attach();

    await vi.advanceTimersByTimeAsync(VACANCY_EXTRACTION_LIMITS.logoTimeoutMs);
    const outcome = await pending;
    finish('a'.repeat(64));
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toEqual(FAILED);
    expect(received?.aborted).toBe(true);
    expect(claim).not.toHaveBeenCalled();
  });

  it('gives the download and the upload one limit of 5 s together', async () => {
    vi.spyOn(loader, 'loadFirst').mockImplementation(
      () =>
        new Promise((resolve) => setTimeout(() => resolve(FAKE_LOGO), 3_000)),
    );
    const store = vi.spyOn(storage, 'store').mockReturnValue(HANGING);
    const settled = vi.fn();
    void attach().then(settled);

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(settled).toHaveBeenCalledExactlyOnceWith(FAILED);
  });

  it('stops when the client disconnects', async () => {
    vi.spyOn(loader, 'loadFirst').mockReturnValue(HANGING);
    const pending = attach();
    await vi.advanceTimersByTimeAsync(0);

    client.abort(new ClientDisconnectedError());

    await expect(pending).resolves.toEqual(FAILED);
    expectWarning({ reason: 'client disconnected' });
  });

  it('logs only the class name of an unexpected error', async () => {
    vi.spyOn(loader, 'loadFirst').mockRejectedValue(
      new TypeError(`cannot read ${LOGO_URL}`),
    );

    const outcome = await attach();

    expect(outcome).toEqual(FAILED);
    expectWarning({ reason: 'TypeError' });
    expect(JSON.stringify(logs.map((spy) => spy.mock.calls))).not.toContain(
      'acme-logo',
    );
  });

  it('does not reject when a collaborator throws synchronously', async () => {
    vi.spyOn(finder, 'find').mockImplementation(() => {
      throw new RangeError('broken page');
    });

    await expect(attach()).resolves.toEqual(FAILED);
    expectWarning({ reason: 'RangeError' });
  });

  it('does not reject when the storage check and the logger both throw', async () => {
    vi.spyOn(storage, 'isConfigured').mockImplementation(() => {
      throw new Error('broken storage');
    });
    warn.mockImplementation(() => {
      throw new Error('broken logger');
    });

    await expect(attach()).resolves.toEqual(FAILED);
  });

  it('fails at once when all page-read slots and the queue are taken', async () => {
    occupy(
      VACANCY_EXTRACTION_LIMITS.pageReadConcurrency +
        VACANCY_EXTRACTION_LIMITS.pageReadQueueLength,
    );
    const load = vi.spyOn(loader, 'loadFirst');

    const outcome = await attach();

    expect(outcome).toEqual(FAILED);
    expect(load).not.toHaveBeenCalled();
    expectWarning({ reason: 'busy' });
  });

  it('gives up after 5 s when no page-read slot becomes free', async () => {
    occupy(VACANCY_EXTRACTION_LIMITS.pageReadConcurrency);
    const load = vi.spyOn(loader, 'loadFirst');
    const pending = attach();

    await vi.advanceTimersByTimeAsync(VACANCY_EXTRACTION_LIMITS.logoTimeoutMs);

    await expect(pending).resolves.toEqual(FAILED);
    expect(load).not.toHaveBeenCalled();
  });
});
