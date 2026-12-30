import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';

/**
 * Reads the S3 settings from the validated configuration. Logo storage is off when there is no
 * access key. Validation guarantees the other five values then, and `getOrThrow` fails fast if
 * that guarantee is ever broken.
 */
@Injectable()
export class LogoStorageSettingsReader {
  /** @param config - The validated configuration. */
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * @returns The settings, or `undefined` when no access key is set.
   */
  read(): LogoStorageSettings | undefined {
    const accessKeyId = this.config.get('S3_ACCESS_KEY_ID', { infer: true });
    if (accessKeyId === undefined) {
      return undefined;
    }
    return {
      endpoint: this.config.getOrThrow('S3_ENDPOINT', { infer: true }),
      region: this.config.getOrThrow('S3_REGION', { infer: true }),
      bucket: this.config.getOrThrow('S3_BUCKET', { infer: true }),
      publicUrl: this.config.getOrThrow('S3_PUBLIC_URL', { infer: true }),
      accessKeyId,
      secretAccessKey: this.config.getOrThrow('S3_SECRET_ACCESS_KEY', {
        infer: true,
      }),
    };
  }
}
