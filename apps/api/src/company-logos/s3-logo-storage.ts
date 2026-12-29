import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { OnModuleDestroy } from '@nestjs/common';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { LOGO_STORAGE } from './company-logos.constants.js';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';
import { LogoStorageError } from './logo-storage.error.js';
import { LogoStorage } from './logo-storage.js';

/** A machine error code such as `ECONNREFUSED`. Anything else is dropped rather than returned. */
const ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,64}$/;

/**
 * Stores logos in an S3-compatible bucket (Neon in production, SeaweedFS locally). Requests use
 * path-style addresses, explicit credentials and no checksum unless the service requires one, so
 * the SDK's default credential chain never runs. Without settings no client is created and
 * nothing is sent.
 */
export class S3LogoStorage extends LogoStorage implements OnModuleDestroy {
  /** `true` when settings were given. */
  readonly isConfigured: boolean;

  /** SDK client, present only when configured. */
  private readonly client: S3Client | undefined;

  /** Bucket name, present only when configured. */
  private readonly bucket: string | undefined;

  /**
   * @param settings - The S3 settings, or `undefined` when logo storage is off.
   */
  constructor(settings: LogoStorageSettings | undefined) {
    super();
    this.isConfigured = settings !== undefined;
    this.client =
      settings === undefined ? undefined : this.createClient(settings);
    this.bucket = settings?.bucket;
  }

  /**
   * Uploads the image under its SHA-256 key. The SDK's abort signal is the caller's signal, so
   * the caller's time limit covers the whole upload.
   *
   * @param image - The WebP bytes.
   * @param signal - Cancels the upload.
   * @returns The 64-character hex key, without the extension.
   * @throws The caller's `signal.reason`, unchanged, when the caller cancelled.
   * @throws LogoStorageError with reason `not-configured`, `http-status`, `network` or `unexpected`.
   */
  async save(image: Buffer, signal: AbortSignal): Promise<string> {
    if (this.client === undefined || this.bucket === undefined) {
      throw new LogoStorageError(LogoStorageErrorReason.NOT_CONFIGURED);
    }
    const key = createHash('sha256').update(image).digest('hex');
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: `${key}.${LOGO_STORAGE.extension}`,
          Body: image,
          ContentType: LOGO_STORAGE.contentType,
          CacheControl: LOGO_STORAGE.cacheControl,
        }),
        { abortSignal: signal },
      );
    } catch (error) {
      if (signal.aborted) {
        throw signal.reason;
      }
      throw this.toStorageError(error);
    }
    return key;
  }

  /** Releases the client's sockets when the application shuts down. */
  onModuleDestroy(): void {
    this.client?.destroy();
  }

  /**
   * Builds the S3 client. Path-style addresses are needed by SeaweedFS and Neon. Checksums are
   * added only when a service requires them, because some S3-compatible services reject the
   * default checksum.
   *
   * @param settings - The configured S3 settings.
   * @returns A client that uses only the given credentials.
   */
  private createClient(settings: LogoStorageSettings): S3Client {
    return new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
      maxAttempts: LOGO_STORAGE.maxAttempts,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  /**
   * Maps an SDK failure to a safe `LogoStorageError`. SDK messages and causes can quote the
   * request, so only the HTTP status or the machine code is kept. The status is read from the
   * `$metadata` of any thrown error: a non-XML error body (an HTML 502, a text 402) makes the SDK
   * throw a plain error that still carries the status.
   *
   * @param error - Whatever the SDK threw.
   * @returns The error to throw in its place.
   */
  private toStorageError(error: unknown): LogoStorageError {
    const status = this.httpStatusOf(error);
    if (status !== undefined && (status < 200 || status > 299)) {
      return new LogoStorageError(LogoStorageErrorReason.HTTP_STATUS, {
        status,
      });
    }
    const code =
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : undefined;
    if (code !== undefined && ERROR_CODE_PATTERN.test(code)) {
      return new LogoStorageError(LogoStorageErrorReason.NETWORK, { code });
    }
    return new LogoStorageError(LogoStorageErrorReason.UNEXPECTED);
  }

  /**
   * @param error - Whatever the SDK threw.
   * @returns The numeric HTTP status in `$metadata.httpStatusCode`, or `undefined` when the error
   * has none.
   */
  private httpStatusOf(error: unknown): number | undefined {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('$metadata' in error)
    ) {
      return undefined;
    }
    const metadata = error.$metadata;
    if (
      typeof metadata !== 'object' ||
      metadata === null ||
      !('httpStatusCode' in metadata)
    ) {
      return undefined;
    }
    const status = metadata.httpStatusCode;
    return typeof status === 'number' && Number.isInteger(status)
      ? status
      : undefined;
  }
}
