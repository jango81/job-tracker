import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BoardModule } from '@/board/board.module.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationMapper } from './mappers/application.mapper.js';
import { StatusHistoryMapper } from './mappers/status-history.mapper.js';

/**
 * Job applications: the `applications` table (the cards of the kanban board), the
 * `status_history` table (their status changes) and the `/applications` endpoints.
 * `DataSource` comes from the global TypeORM root module; `BoardModule` provides the
 * per-user board lock and the positions inside a column.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Application, StatusHistoryEntry]),
    BoardModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ApplicationMapper, StatusHistoryMapper],
})
export class ApplicationsModule {}
