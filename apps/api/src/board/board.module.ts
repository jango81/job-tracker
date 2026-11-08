import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { BoardController } from './board.controller.js';
import { BoardOrderService } from './board-order.service.js';
import { BoardService } from './board.service.js';
import { BoardMapper } from './mappers/board.mapper.js';

/**
 * The kanban board: `GET /board` and the positions of cards inside the columns
 * (`BoardOrderService`, the only owner of `board_order` mutations). `ApplicationsModule`
 * imports this module to keep `board_order` dense when cards are created, moved and
 * deleted. The module reads the `Application` entity but does not import
 * `ApplicationsModule`, so there is no import cycle.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Application])],
  controllers: [BoardController],
  providers: [BoardOrderService, BoardService, BoardMapper],
  exports: [BoardOrderService],
})
export class BoardModule {}
