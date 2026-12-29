import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';

/**
 * Reads the S3 settings from the validated configuration. Validation already requires all six
 * variables once one credential is set, so this returns settings only when all six are present,
 * and `undefined` (logo storage off) otherwise.
 */
@Injectable()
export class LogoStorageSettingsReader {
  /** @param config - The validated configuration. */
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * @returns The settings, or `undefined` when any of the six variables is not set.
   */
  read(): LogoStorageSettings | undefined {
    const endpoint = this.config.get('S3_ENDPOINT', { infer: true });
    const region = this.config.get('S3_REGION', { infer: true });
    const bucket = this.config.get('S3_BUCKET', { infer: true });
    const publicUrl = this.config.get('S3_PUBLIC_URL', { infer: true });
    const accessKeyId = this.config.get('S3_ACCESS_KEY_ID', { infer: true });
    const secretAccessKey = this.config.get('S3_SECRET_ACCESS_KEY', {
      infer: true,
    });
    if (
      endpoint === undefined ||
      region === undefined ||
      bucket === undefined ||
      publicUrl === undefined ||
      accessKeyId === undefined ||
      secretAccessKey === undefined
    ) {
      return undefined;
    }
    return {
      endpoint,
      region,
      bucket,
      publicUrl,
      accessKeyId,
      secretAccessKey,
    };
  }
}
