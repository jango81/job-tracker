import sharp from 'sharp';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { CompanyNameMatcher } from '@/common/utils/company-name-matcher.js';
import { TextNormalizer } from '@/common/utils/text-normalizer.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { LogoDraftStore } from '@/company-logos/logo-draft.store.js';
import { LogoImageNormalizer } from '@/company-logos/logo-image.normalizer.js';
import { LogoStorage } from '@/company-logos/logo-storage.js';
import { FakeLogoStorage } from '../../test/doubles/fake-logo-storage.js';
import { buildJobPosting } from '../../test/builders/vacancy-page.builder.js';
import { LogoResult } from './enums/logo-result.enum.js';
import type { LogoLoad } from './interfaces/logo-load.interface.js';
import { CompanyLogoLoader } from './page/company-logo-loader.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';
import { VacancyLogoFinder } from './vacancy-logo-finder.js';

const USER_ID = 'user-1';
const COMPANY = 'Acme Oy';
const LOGO_LINK = 'https://cdn.example.com/acme-logo.png';
const DRAFT_ID = '6f1c2b8e-3d4a-4e5f-9a7b-1c2d3e4f5a6b';
const DATA_URL_PREFIX = 'data:image/webp;base64,';

/** Lets pending promise callbacks run; timers stay fake. */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('VacancyLogoFinder', () => {
  let png: Buffer;
  let webp: Buffer;
  let loader: CompanyLogoLoader;
  let drafts: LogoDraftStore;
  let loadBytes: ReturnType<typeof vi.spyOn>;
  let stageDraft: ReturnType<typeof vi.spyOn>;

  /** Builds the finder with logos on or off. The loader and the draft store are spies. */
  function buildFinder(configured = true): VacancyLogoFinder {
    const storage: LogoStorage = new FakeLogoStorage(configured);
    return new VacancyLogoFinder(
      storage,
      loader,
      new LogoImageNormalizer(),
      new CompanyNameMatcher(new TextNormalizer()),
      drafts,
      new DeadlineRunner(),
      new TimeoutRunner(),
    );
  }

  beforeAll(async () => {
    png = await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#ff0000' },
    })
      .png()
      .toBuffer();
    webp = await sharp(png).webp().toBuffer();
  });

  beforeEach(() => {
    // Only the methods the finder calls are used, so the constructors are skipped: the spies
    // replace `load` and `stage`, and the network and Redis collaborators are never reached.
    loader = Object.create(CompanyLogoLoader.prototype);
    drafts = Object.create(LogoDraftStore.prototype);
    loadBytes = vi.spyOn(loader, 'load').mockResolvedValue(png);
    stageDraft = vi.spyOn(drafts, 'stage').mockResolvedValue(DRAFT_ID);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('load', () => {
    it('returns off and requests nothing when logos are not configured', async () => {
      const finder = buildFinder(false);

      const load = await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(load).toEqual({ image: null, failure: LogoResult.OFF });
      expect(loadBytes).not.toHaveBeenCalled();
    });

    it('returns none without requesting anything when the posting has no logo link', async () => {
      const finder = buildFinder();

      const load = await finder.load(
        buildJobPosting({ logoLink: null }),
        new AbortController().signal,
      );

      expect(load).toEqual({ image: null, failure: LogoResult.NONE });
      expect(loadBytes).not.toHaveBeenCalled();
    });

    it('returns none when the page declares no posting', async () => {
      const finder = buildFinder();

      const load = await finder.load(null, new AbortController().signal);

      expect(load).toEqual({ image: null, failure: LogoResult.NONE });
    });

    it('requests the logo link of the posting', async () => {
      const finder = buildFinder();

      await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(loadBytes).toHaveBeenCalledWith(
        LOGO_LINK,
        expect.any(AbortSignal),
      );
    });

    it('returns the converted WebP image of the loaded logo', async () => {
      const finder = buildFinder();

      const load = await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(load.image).not.toBeNull();
      expect((await sharp(load.image ?? png).metadata()).format).toBe('webp');
    });

    it('returns not-loaded when the loader gives no image', async () => {
      loadBytes.mockResolvedValue(null);
      const finder = buildFinder();

      const load = await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(load).toEqual({ image: null, failure: LogoResult.NOT_LOADED });
    });

    it('returns not-loaded when the loader throws an unexpected error', async () => {
      loadBytes.mockRejectedValue(new Error('unexpected loader failure'));
      const finder = buildFinder();

      const load = await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(load).toEqual({ image: null, failure: LogoResult.NOT_LOADED });
    });

    it('returns bad-image when the downloaded bytes are not an accepted image', async () => {
      loadBytes.mockResolvedValue(Buffer.from('<html>not an image</html>'));
      const finder = buildFinder();

      const load = await finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        new AbortController().signal,
      );

      expect(load).toEqual({ image: null, failure: LogoResult.BAD_IMAGE });
    });

    it('returns not-loaded when the loader hangs, exactly at the logo time limit', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      loadBytes.mockReturnValue(new Promise<never>(() => undefined));
      const finder = buildFinder();
      let settled = false;
      const pending = finder
        .load(
          buildJobPosting({ logoLink: LOGO_LINK }),
          new AbortController().signal,
        )
        .then((load) => {
          settled = true;
          return load;
        });

      await vi.advanceTimersByTimeAsync(
        VACANCY_EXTRACTION_LIMITS.logoLoadTimeoutMs - 1,
      );
      await flush();
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);

      expect(await pending).toEqual({
        image: null,
        failure: LogoResult.NOT_LOADED,
      });
    });

    it('returns not-loaded when the caller aborts while the logo is loading', async () => {
      loadBytes.mockReturnValue(new Promise<never>(() => undefined));
      const finder = buildFinder();
      const caller = new AbortController();
      const pending = finder.load(
        buildJobPosting({ logoLink: LOGO_LINK }),
        caller.signal,
      );

      caller.abort(new Error('caller left'));

      expect(await pending).toEqual({
        image: null,
        failure: LogoResult.NOT_LOADED,
      });
    });
  });

  describe('stage', () => {
    /** A loaded logo, as `load` returns it. Set before each test, after `webp` exists. */
    let loaded: LogoLoad;

    beforeEach(() => {
      loaded = { image: webp };
    });

    it('returns ready with the draft id and the WebP as a data URL when the company matches', async () => {
      const finder = buildFinder();

      const staged = await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: 'Acme' }),
        COMPANY,
        loaded,
      );

      expect(staged.result).toBe(LogoResult.READY);
      expect(staged.logo?.draftId).toBe(DRAFT_ID);
      expect(staged.logo?.dataUrl.startsWith(DATA_URL_PREFIX)).toBe(true);
      expect(
        Buffer.from(
          (staged.logo?.dataUrl ?? '').slice(DATA_URL_PREFIX.length),
          'base64',
        ),
      ).toEqual(webp);
    });

    it('stores the draft for the user who asked for it', async () => {
      const finder = buildFinder();

      await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: COMPANY }),
        COMPANY,
        loaded,
      );

      expect(stageDraft).toHaveBeenCalledWith(USER_ID, webp);
    });

    it('returns name-mismatch and stores nothing when the logo belongs to a recruiting agency', async () => {
      const finder = buildFinder();

      const staged = await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: 'Recruit Agency Oy' }),
        COMPANY,
        loaded,
      );

      expect(staged).toEqual({ result: LogoResult.NAME_MISMATCH, logo: null });
      expect(stageDraft).not.toHaveBeenCalled();
    });

    it('returns name-mismatch when the draft has no company', async () => {
      const finder = buildFinder();

      const staged = await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: COMPANY }),
        null,
        loaded,
      );

      expect(staged).toEqual({ result: LogoResult.NAME_MISMATCH, logo: null });
      expect(stageDraft).not.toHaveBeenCalled();
    });

    it('returns the failure of the load without storing anything when there is no image', async () => {
      const finder = buildFinder();

      const staged = await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: COMPANY }),
        COMPANY,
        { image: null, failure: LogoResult.NOT_LOADED },
      );

      expect(staged).toEqual({ result: LogoResult.NOT_LOADED, logo: null });
      expect(stageDraft).not.toHaveBeenCalled();
    });

    it('returns not-staged when Redis fails', async () => {
      stageDraft.mockRejectedValue(new Error('redis is down'));
      const finder = buildFinder();

      const staged = await finder.stage(
        USER_ID,
        buildJobPosting({ companyName: COMPANY }),
        COMPANY,
        loaded,
      );

      expect(staged).toEqual({ result: LogoResult.NOT_STAGED, logo: null });
    });

    it('returns not-staged after the time limit when Redis does not answer', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      stageDraft.mockReturnValue(new Promise<never>(() => undefined));
      const finder = buildFinder();
      const pending = finder.stage(
        USER_ID,
        buildJobPosting({ companyName: COMPANY }),
        COMPANY,
        loaded,
      );

      await vi.advanceTimersByTimeAsync(
        VACANCY_EXTRACTION_LIMITS.logoStageTimeoutMs,
      );

      expect(await pending).toEqual({
        result: LogoResult.NOT_STAGED,
        logo: null,
      });
    });
  });
});
