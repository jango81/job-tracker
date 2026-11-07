import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from './entities/application.entity.js';

/** Job applications: the `applications` table, the cards of the kanban board. */
@Module({
  imports: [TypeOrmModule.forFeature([Application])],
})
export class ApplicationsModule {}
