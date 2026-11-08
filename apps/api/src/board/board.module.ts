import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { UsersModule } from '@/users/users.module.js';
import { BoardController } from './board.controller.js';
import { BoardLockService } from './board-lock.service.js';
import { BoardPositionService } from './board-position.service.js';
import { BoardService } from './board.service.js';
import { BoardMapper } from './mappers/board.mapper.js';

/**
 * The kanban board: `GET /board`, the per-user board lock (`BoardLockService`) and the
 * positions of cards inside the columns (`BoardPositionService`, the only owner of
 * `board_order` mutations). `ApplicationsModule` imports this module to take the lock
 * and keep `board_order` dense when cards are created, moved and deleted. The module
 * reads the `Application` entity but does not import `ApplicationsModule`, so there is
 * no import cycle; `UsersModule` provides the lock query.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Application]), UsersModule],
  controllers: [BoardController],
  providers: [
    BoardLockService,
    BoardPositionService,
    BoardService,
    BoardMapper,
  ],
  exports: [BoardLockService, BoardPositionService],
})
export class BoardModule {}
