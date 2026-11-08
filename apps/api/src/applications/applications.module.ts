import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '@/users/users.module.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';
import { BoardOrderService } from './board-order.service.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationMapper } from './mappers/application.mapper.js';

/**
 * Job applications: the `applications` table (the cards of the kanban board), the
 * `status_history` table (their status changes) and the `/applications` endpoints.
 * `DataSource` comes from the global TypeORM root module; `UsersModule` provides the
 * per-user board lock.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Application, StatusHistoryEntry]),
    UsersModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, BoardOrderService, ApplicationMapper],
})
export class ApplicationsModule {}
