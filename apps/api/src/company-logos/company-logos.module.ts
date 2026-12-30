import { Module } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LogoAttacher } from './logo-attacher.js';
import { LogoDraftStore } from './logo-draft.store.js';
import { LogoImageNormalizer } from './logo-image.normalizer.js';
import { LogoStorage } from './logo-storage.js';
import { LogoStorageSettingsReader } from './logo-storage-settings.reader.js';
import { LogoUrlBuilder } from './logo-url.builder.js';
import { S3LogoStorage } from './s3-logo-storage.js';

/**
 * Provides and exports `LogoStorage`, `LogoUrlBuilder`, `LogoImageNormalizer`,
 * `LogoDraftStore` and `LogoAttacher`. Storage is built from the validated `S3_*` settings:
 * without credentials it is off, sends nothing and gives no URLs. Drafts use the global
 * Redis client.
 *
 * Creating the module creates `LogoImageNormalizer`, which applies the process-wide sharp
 * settings (one thread, cache off, only the accepted loaders), so they are in place at API
 * start. Configuration comes from the global `ConfigModule`.
 */
@Module({
  providers: [
    LogoStorageSettingsReader,
    {
      provide: LogoStorage,
      inject: [LogoStorageSettingsReader],
      useFactory: (reader: LogoStorageSettingsReader) =>
        new S3LogoStorage(reader.read()),
    },
    {
      provide: LogoUrlBuilder,
      inject: [LogoStorageSettingsReader],
      useFactory: (reader: LogoStorageSettingsReader) =>
        new LogoUrlBuilder(reader.read()?.publicUrl),
    },
    LogoImageNormalizer,
    LogoDraftStore,
    DeadlineRunner,
    LogoAttacher,
  ],
  exports: [
    LogoStorage,
    LogoUrlBuilder,
    LogoImageNormalizer,
    LogoDraftStore,
    LogoAttacher,
  ],
})
export class CompanyLogosModule {}
