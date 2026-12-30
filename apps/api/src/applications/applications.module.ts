import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BoardModule } from '@/board/board.module.js';
import { CompanyNameMatcher } from '@/common/utils/company-name-matcher.js';
import { TextNormalizer } from '@/common/utils/text-normalizer.js';
import { CompanyLogosModule } from '@/company-logos/company-logos.module.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';
import { ContactsController } from './contacts.controller.js';
import { Application } from './entities/application.entity.js';
import { RecruiterContact } from './entities/recruiter-contact.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationMapper } from './mappers/application.mapper.js';
import { RecruiterContactMapper } from './mappers/recruiter-contact.mapper.js';
import { StatusHistoryMapper } from './mappers/status-history.mapper.js';
import { RecruiterContactsController } from './recruiter-contacts.controller.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/**
 * Job applications: the `applications` table (the cards of the kanban board), the
 * `status_history` table (their status changes), the `recruiter_contacts` table (the
 * recruiters and other contacts of an application), the `/applications` endpoints, the
 * `/applications/:id/contacts` endpoints and the `/contacts` list.
 * `DataSource` comes from the global TypeORM root module; `BoardModule` provides the
 * per-user board lock and the positions inside a column.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Application,
      StatusHistoryEntry,
      RecruiterContact,
    ]),
    BoardModule,
    CompanyLogosModule,
  ],
  controllers: [
    ApplicationsController,
    RecruiterContactsController,
    ContactsController,
  ],
  providers: [
    ApplicationsService,
    ApplicationMapper,
    StatusHistoryMapper,
    RecruiterContactsService,
    RecruiterContactMapper,
    CompanyNameMatcher,
    TextNormalizer,
  ],
})
export class ApplicationsModule {}
