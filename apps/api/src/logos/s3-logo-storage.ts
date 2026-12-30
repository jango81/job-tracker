import { createHash } from 'node:crypto';
import type { OnApplicationShutdown } from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import type { LogoImage } from '@/vacancy-extraction/logo/interfaces/logo-image.interface.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import type { S3Settings } from './interfaces/s3-settings.interface.js';
import { LogoStorageError } from './logo-storage.error.js';
import { LogoStorage } from './logo-storage.js';
import { LOGO_OBJECT } from './logos.constants.js';

/** The client with the bucket it writes to; exists only when storage is configured. */
interface S3Target {
  readonly client: S3Client;
  readonly bucket: string;
}

/** `LogoStorage` on any S3-compatible service, with path-style URLs. */
export class S3LogoStorage
  extends LogoStorage
  implements OnApplicationShutdown
{
  private readonly target: S3Target | null;

  /**
   * @param settings - Validated settings. Endpoint, region and credentials are passed
   * explicitly, so the SDK does not look them up in profiles or instance metadata.
   * @param errorCodes - Reads the network code of a failure.
   */
  constructor(
    settings: S3Settings,
    private readonly errorCodes: ErrorCodeReader,
  ) {
    super();
    this.target = this.createTarget(settings);
  }

  isConfigured(): boolean {
    return this.target !== null;
  }

  async store(image: LogoImage, signal: AbortSignal): Promise<string> {
    if (this.target === null) {
      throw new LogoStorageError(LogoStorageErrorReason.NOT_CONFIGURED);
    }
    signal.throwIfAborted();
    const key = createHash('sha256').update(image.bytes).digest('hex');
    try {
      await this.target.client.send(
        new PutObjectCommand({
          Bucket: this.target.bucket,
          Key: key,
          Body: image.bytes,
          ContentType: image.type,
          CacheControl: LOGO_OBJECT.CACHE_CONTROL,
        }),
        { abortSignal: signal },
      );
      return key;
    } catch (error: unknown) {
      signal.throwIfAborted();
      throw this.toStorageError(error);
    }
  }

  /** Closes the client's connections. */
  onApplicationShutdown(): void {
    this.target?.client.destroy();
  }

  private createTarget({
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
  }: S3Settings): S3Target | null {
    // Env validation guarantees that an access key comes with all the others.
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
      return null;
    }
    const client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
      // Off explicitly: AWS_* variables or ~/.aws/config could turn them on and break uploads.
      useFipsEndpoint: false,
      useDualstackEndpoint: false,
      // NODE_TLS_REJECT_UNAUTHORIZED=0 must not turn certificate checks off.
      requestHandler: { httpsAgent: { rejectUnauthorized: true } },
      maxAttempts: LOGO_OBJECT.MAX_ATTEMPTS,
      // Other S3 implementations do not all accept the SDK's default checksums.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    return { client, bucket };
  }

  /** Keeps only the status or the network code of an SDK error. */
  private toStorageError(error: unknown): LogoStorageError {
    const status = this.readStatus(error);
    return status === undefined
      ? new LogoStorageError(
          LogoStorageErrorReason.REQUEST_FAILED,
          undefined,
          this.errorCodes.read(error),
        )
      : new LogoStorageError(LogoStorageErrorReason.HTTP_STATUS, status);
  }

  private readStatus(error: unknown): number | undefined {
    if (typeof error !== 'object' || error === null) {
      return undefined;
    }
    const metadata: unknown = Reflect.get(error, '$metadata');
    if (typeof metadata !== 'object' || metadata === null) {
      return undefined;
    }
    const status: unknown = Reflect.get(metadata, 'httpStatusCode');
    return typeof status === 'number' ? status : undefined;
  }
}
