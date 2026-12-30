import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { LogoClaims } from './logo-claims.js';
import { LogoStorage } from './logo-storage.js';
import { S3LogoStorage } from './s3-logo-storage.js';

/**
 * Provides `LogoStorage` and `LogoClaims`. The storage is built from the validated `S3_*`
 * settings; without an access key it is off. Configuration and Redis come from global modules.
 */
@Module({
  providers: [
    ErrorCodeReader,
    TimeoutRunner,
    LogoClaims,
    {
      provide: LogoStorage,
      inject: [ConfigService, ErrorCodeReader],
      useFactory: (
        config: ConfigService<EnvironmentVariables, true>,
        errorCodes: ErrorCodeReader,
      ) =>
        new S3LogoStorage(
          {
            endpoint: config.get('S3_ENDPOINT', { infer: true }),
            region: config.get('S3_REGION', { infer: true }),
            bucket: config.get('S3_BUCKET', { infer: true }),
            accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
            secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', {
              infer: true,
            }),
          },
          errorCodes,
        ),
    },
  ],
  exports: [LogoStorage, LogoClaims],
})
export class LogosModule {}
