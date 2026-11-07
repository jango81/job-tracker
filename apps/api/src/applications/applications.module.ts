import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationMapper } from './mappers/application.mapper.js';

/**
 * Job applications: the `applications` table (the cards of the kanban board) and the
 * `status_history` table (their status changes).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Application, StatusHistoryEntry])],
  providers: [ApplicationMapper],
})
export class ApplicationsModule {}
