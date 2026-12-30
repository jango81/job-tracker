import { Logger } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LOGO_KEY } from '../../test/builders/logo.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { LOGO_ATTACH } from './company-logos.constants.js';
import { LogoAttachFailureReason } from './enums/logo-attach-failure-reason.enum.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { LogoAttacher } from './logo-attacher.js';
import { LogoDraftStore } from './logo-draft.store.js';
import { LogoStorageError } from './logo-storage.error.js';
import { LogoStorage } from './logo-storage.js';

/** Id of the draft that the vacancy extraction returned. */
const DRAFT_ID = '9d2c1a7e-3b4f-4c5d-8e6f-7a8b9c0d1e2f';

/** The WebP bytes of the draft. Only identity matters here, so any bytes will do. */
const IMAGE = Buffer.from('waiting logo bytes');

/** A promise that never settles, as a Redis or storage call that hangs. */
const hangs = (): Promise<never> => new Promise<never>(() => undefined);

/** Spies on the warnings of the logger without printing them. */
const spyOnWarnings = () =>
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

describe('LogoAttacher.attach', () => {
  let find: ReturnType<typeof vi.fn<LogoDraftStore['find']>>;
  let save: ReturnType<typeof vi.fn<LogoStorage['save']>>;
  let attacher: LogoAttacher;

  /** Builds the attacher under test with the current doubles. */
  const buildAttacher = (isConfigured = true): LogoAttacher =>
    new LogoAttacher({ find }, { isConfigured, save }, new DeadlineRunner());

  beforeEach(() => {
    vi.useFakeTimers();
    find = vi.fn<LogoDraftStore['find']>().mockResolvedValue(IMAGE);
    save = vi.fn<LogoStorage['save']>().mockResolvedValue(LOGO_KEY);
    attacher = buildAttacher();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns the key of the logo stored from the draft', async () => {
    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBe(LOGO_KEY);
    expect(save).toHaveBeenCalledWith(IMAGE, expect.any(AbortSignal));
  });

  it('looks the draft up under the owner id and the draft id', async () => {
    await attacher.attach(USER_ID, DRAFT_ID);

    expect(find).toHaveBeenCalledWith(USER_ID, DRAFT_ID);
  });

  it('returns null without reading the draft or logging when the storage is off', async () => {
    attacher = buildAttacher(false);
    const warn = spyOnWarnings();

    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBeNull();
    expect(find).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null and logs the draft-not-found reason once when the draft is unknown, expired or of another user', async () => {
    find.mockResolvedValue(null);
    const warn = spyOnWarnings();

    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        reason: LogoAttachFailureReason.DRAFT_NOT_FOUND,
      }),
    );
  });

  it('returns null and logs the storage reason and status when the upload is refused', async () => {
    save.mockRejectedValue(
      new LogoStorageError(LogoStorageErrorReason.HTTP_STATUS, { status: 403 }),
    );
    const warn = spyOnWarnings();

    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        reason: LogoStorageErrorReason.HTTP_STATUS,
        status: 403,
      }),
    );
  });

  it('returns null and logs the storage reason and code when the storage is unreachable', async () => {
    save.mockRejectedValue(
      new LogoStorageError(LogoStorageErrorReason.NETWORK, {
        code: 'ECONNREFUSED',
      }),
    );
    const warn = spyOnWarnings();

    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: LogoStorageErrorReason.NETWORK,
        code: 'ECONNREFUSED',
      }),
    );
  });

  it('returns null and logs attach-failed without the error text when the Redis read fails', async () => {
    find.mockRejectedValue(new Error('connection to redis-host lost'));
    const warn = spyOnWarnings();

    const key = await attacher.attach(USER_ID, DRAFT_ID);

    expect(key).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        reason: LogoAttachFailureReason.ATTACH_FAILED,
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('redis-host');
  });

  it('returns null after the time limit when the Redis read hangs', async () => {
    find.mockImplementation(hangs);
    const warn = spyOnWarnings();

    const attach = attacher.attach(USER_ID, DRAFT_ID);
    await vi.advanceTimersByTimeAsync(LOGO_ATTACH.timeoutMilliseconds);

    await expect(attach).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        reason: LogoAttachFailureReason.TIMEOUT,
      }),
    );
  });

  it('returns null after the time limit when the upload hangs and ignores its signal', async () => {
    save.mockImplementation(hangs);
    const warn = spyOnWarnings();

    const attach = attacher.attach(USER_ID, DRAFT_ID);
    await vi.advanceTimersByTimeAsync(LOGO_ATTACH.timeoutMilliseconds);

    await expect(attach).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: LogoAttachFailureReason.TIMEOUT }),
    );
  });

  it('aborts the upload signal when the time limit passes', async () => {
    save.mockImplementation(hangs);

    const attach = attacher.attach(USER_ID, DRAFT_ID);
    await vi.advanceTimersByTimeAsync(LOGO_ATTACH.timeoutMilliseconds);
    await attach;

    const [, signal] = save.mock.calls[0];
    expect(signal.aborted).toBe(true);
  });
});
