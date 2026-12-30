import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { REDIS_CLIENT } from '@/common/constants.js';
import { LogoClaims } from './logo-claims.js';
import { LogoStorage } from './logo-storage.js';
import { LogosModule } from './logos.module.js';

const SETTINGS = {
  S3_ENDPOINT: 'http://127.0.0.1:8333',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'company-logos',
  S3_ACCESS_KEY_ID: 'job-tracker-local',
  S3_SECRET_ACCESS_KEY: 'job-tracker-local-secret',
};

/** Builds the module with stand-ins for the global configuration and Redis. */
async function compile(settings: Record<string, string>) {
  @Global()
  @Module({
    providers: [
      { provide: ConfigService, useValue: new ConfigService(settings) },
      { provide: REDIS_CLIENT, useValue: {} },
    ],
    exports: [ConfigService, REDIS_CLIENT],
  })
  class GlobalsModule {}

  return Test.createTestingModule({
    imports: [GlobalsModule, LogosModule],
  }).compile();
}

describe('LogosModule', () => {
  it.each([
    { name: 'with settings', settings: SETTINGS, configured: true },
    { name: 'without settings', settings: {}, configured: false },
  ])('resolves $name', async ({ settings, configured }) => {
    const moduleRef = await compile(settings);

    const storage = moduleRef.get(LogoStorage);

    expect(storage.isConfigured()).toBe(configured);
    expect(moduleRef.get(LogoClaims)).toBeInstanceOf(LogoClaims);
    await moduleRef.close();
  });
});
