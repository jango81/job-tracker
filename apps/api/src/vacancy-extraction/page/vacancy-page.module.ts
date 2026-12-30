import { Module } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { GuardedLookup } from './guarded-lookup.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import {
  DEFAULT_HOST_RESOLVER_OPTIONS,
  HOST_RESOLVER_OPTIONS,
} from './host-resolver.constants.js';
import { HostAddressResolver } from './host-address-resolver.js';
import { HostResolver } from './host-resolver.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { HttpVacancyPageReader } from './http-vacancy-page-reader.js';
import { JobPostingReader } from './job-posting.reader.js';
import { PageDecoder } from './page-decoder.js';
import { PageUrlValidator } from './page-url.validator.js';
import {
  DEFAULT_PAGE_LOADER_OPTIONS,
  PAGE_LOADER_OPTIONS,
} from './page.constants.js';
import { PublicAddressPolicy } from './public-address.policy.js';
import { RobotsPolicy } from './robots-policy.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';
import { VacancyPageParser } from './vacancy-page-parser.js';
import { VacancyPageReader } from './vacancy-page-reader.js';

/**
 * Provides the only safe ways to fetch a link given by a user: `VacancyPageReader` for a
 * vacancy page, and `GuardedHttpClient` with `RobotsPolicy` for other files of a site.
 */
@Module({
  providers: [
    { provide: PAGE_LOADER_OPTIONS, useValue: DEFAULT_PAGE_LOADER_OPTIONS },
    { provide: VacancyPageReader, useClass: HttpVacancyPageReader },
    GuardedHttpClient,
    GuardedLookup,
    HiddenElementDetector,
    { provide: HOST_RESOLVER_OPTIONS, useValue: DEFAULT_HOST_RESOLVER_OPTIONS },
    { provide: HostAddressResolver, useClass: HostResolver },
    HtmlContentExtractor,
    JobPostingReader,
    DeadlineRunner,
    PageDecoder,
    PageUrlValidator,
    PublicAddressPolicy,
    RobotsPolicy,
    RobotsTxtReducer,
    VacancyPageParser,
  ],
  exports: [VacancyPageReader, GuardedHttpClient, RobotsPolicy],
})
export class VacancyPageModule {}
