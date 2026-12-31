import { Injectable, Logger, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { VacancyPageUnavailableException } from '../exceptions/vacancy-page-unavailable.exception.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { HttpVacancyPageReader } from './http-vacancy-page-reader.js';
import { RobotsPolicy } from './robots-policy.js';
import { VacancyPageModule } from './vacancy-page.module.js';
import { VacancyPageReader } from './vacancy-page-reader.js';

@Injectable()
class PageClientConsumer {
  constructor(
    readonly client: GuardedHttpClient,
    readonly robots: RobotsPolicy,
  ) {}
}

@Module({ imports: [VacancyPageModule], providers: [PageClientConsumer] })
class ConsumerModule {}

// Production wiring on purpose: no provider is overridden.
describe('VacancyPageModule', () => {
  let app: TestingModule;
  let reader: VacancyPageReader;

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [VacancyPageModule],
    }).compile();
    reader = app.get(VacancyPageReader, { strict: false });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('provides the HTTP reader', () => {
    expect(reader).toBeInstanceOf(HttpVacancyPageReader);
  });

  it('lets an importing module inject the client and the robots policy', async () => {
    const consumerApp = await Test.createTestingModule({
      imports: [ConsumerModule],
    }).compile();

    const consumer = consumerApp.get(PageClientConsumer, { strict: false });

    expect(consumer.client).toBeInstanceOf(GuardedHttpClient);
    expect(consumer.robots).toBeInstanceOf(RobotsPolicy);
    await consumerApp.close();
  });

  it.each([
    { url: 'http://127.0.0.1/', host: '127.0.0.1' },
    { url: 'http://[::1]/', host: '[::1]' },
    { url: 'http://localhost/', host: 'localhost' },
    { url: 'http://169.254.169.254/latest/', host: '169.254.169.254' },
  ])('refuses the internal link $url', async ({ url, host }) => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    await expect(
      reader.read(url, new AbortController().signal),
    ).rejects.toThrow(VacancyPageUnavailableException);

    expect(warn).toHaveBeenCalledExactlyOnceWith({
      msg: 'vacancy page not read',
      host,
      reason: PageFailureReason.FORBIDDEN_ADDRESS,
      status: undefined,
    });
  });
});
