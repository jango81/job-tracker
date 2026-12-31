import { Module } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { LlmModule } from '@/llm/llm.module.js';
import { LogosModule } from '@/logos/logos.module.js';
import { VacancyPageModule } from './page/vacancy-page.module.js';
import { DraftCleaner } from './extractor/draft-cleaner.js';
import { DraftGrounder } from './extractor/draft-grounder.js';
import { ExtractionAnswerReader } from './extractor/extraction-answer.reader.js';
import { NotesComposer } from './extractor/notes-composer.js';
import { PageInputBuilder } from './extractor/page-input.builder.js';
import { TextLimiter } from './extractor/text-limiter.js';
import { CompanyNameMatcher } from './logo/company-name.matcher.js';
import { ImageInspector } from './logo/image-inspector.js';
import { JpegImageReader } from './logo/jpeg-image.reader.js';
import { LogoCandidateFinder } from './logo/logo-candidate.finder.js';
import { LogoImageLoader } from './logo/logo-image-loader.js';
import { PngImageReader } from './logo/png-image.reader.js';
import { VacancyLogoService } from './logo/vacancy-logo.service.js';
import { WebpImageReader } from './logo/webp-image.reader.js';
import { TextSanitizer } from './extractor/text-sanitizer.js';
import { VacancyPromptBuilder } from './extractor/vacancy-prompt.builder.js';
import {
  DEFAULT_EXTRACTION_QUOTA_LIMITS,
  EXTRACTION_QUOTA_LIMITS,
} from './quota/extraction-quota.constants.js';
import { ExtractionQuotaService } from './quota/extraction-quota.service.js';
import { ExtractionQuotaWindow } from './quota/extraction-quota-window.js';
import { PageReadLimiter } from './page-read-limiter.js';
import { TextNormalizer } from './text-normalizer.js';
import { UserExtractionSlots } from './user-extraction-slots.js';
import { VacancyExtractionController } from './vacancy-extraction.controller.js';
import { VacancyExtractionFailurePolicy } from './vacancy-extraction-failure-policy.js';
import { VacancyExtractionLogger } from './vacancy-extraction-logger.js';
import { VacancyExtractionPipeline } from './vacancy-extraction-pipeline.js';
import { VacancyExtractionResponseMapper } from './vacancy-extraction-response.mapper.js';
import { VacancyExtractionService } from './vacancy-extraction.service.js';
import { VacancyExtractor } from './vacancy-extractor.js';

/**
 * Vacancy extraction endpoints: reads a vacancy from a link with the LLM client and the page
 * loader, within the daily quota, and stores the company logo found on the page. The global
 * Redis client is used for the counters.
 */
@Module({
  imports: [LlmModule, LogosModule, VacancyPageModule],
  controllers: [VacancyExtractionController],
  providers: [
    ErrorCodeReader,
    ExtractionQuotaService,
    ExtractionQuotaWindow,
    {
      provide: EXTRACTION_QUOTA_LIMITS,
      useValue: DEFAULT_EXTRACTION_QUOTA_LIMITS,
    },
    DeadlineRunner,
    TimeoutRunner,
    PageReadLimiter,
    DraftCleaner,
    DraftGrounder,
    TextNormalizer,
    ExtractionAnswerReader,
    NotesComposer,
    PageInputBuilder,
    TextLimiter,
    TextSanitizer,
    VacancyPromptBuilder,
    VacancyExtractor,
    VacancyExtractionPipeline,
    VacancyExtractionFailurePolicy,
    VacancyExtractionLogger,
    VacancyExtractionResponseMapper,
    VacancyExtractionService,
    UserExtractionSlots,
    CompanyNameMatcher,
    LogoCandidateFinder,
    PngImageReader,
    JpegImageReader,
    WebpImageReader,
    ImageInspector,
    LogoImageLoader,
    VacancyLogoService,
  ],
})
export class VacancyExtractionModule {}
