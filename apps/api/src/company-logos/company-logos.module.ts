import { Module } from '@nestjs/common';
import { LogoStorage } from './logo-storage.js';
import { LogoStorageSettingsReader } from './logo-storage-settings.reader.js';
import { LogoUrlBuilder } from './logo-url.builder.js';
import { S3LogoStorage } from './s3-logo-storage.js';

/**
 * Provides `LogoStorage` and `LogoUrlBuilder`. Both are built from the validated `S3_*`
 * settings: without credentials storage is off, sends nothing and gives no URLs. Configuration
 * comes from the global `ConfigModule`.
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
      inject: [LogoStorage, LogoStorageSettingsReader],
      useFactory: (storage: LogoStorage, reader: LogoStorageSettingsReader) =>
        new LogoUrlBuilder(storage, reader.read()?.publicUrl),
    },
  ],
  exports: [LogoStorage, LogoUrlBuilder],
})
export class CompanyLogosModule {}
