import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { REDIS_CLIENT } from '@/common/constants.js';
import { VacancyLogoService } from './logo/vacancy-logo.service.js';
import { VacancyExtractionModule } from './vacancy-extraction.module.js';
import { VacancyExtractionService } from './vacancy-extraction.service.js';

/** Stand-ins for the global configuration and Redis. */
@Global()
@Module({
  providers: [
    { provide: ConfigService, useValue: new ConfigService({}) },
    { provide: REDIS_CLIENT, useValue: {} },
  ],
  exports: [ConfigService, REDIS_CLIENT],
})
class GlobalsModule {}

// Production wiring on purpose: no provider is overridden.
describe('VacancyExtractionModule', () => {
  it('resolves the extraction service with its logo step', async () => {
    const app = await Test.createTestingModule({
      imports: [GlobalsModule, VacancyExtractionModule],
    }).compile();

    expect(app.get(VacancyExtractionService)).toBeInstanceOf(
      VacancyExtractionService,
    );
    expect(app.get(VacancyLogoService)).toBeInstanceOf(VacancyLogoService);
    await app.close();
  });
});
