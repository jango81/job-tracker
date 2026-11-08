import { Module } from '@nestjs/common';
import { BoardOrderService } from './board-order.service.js';

/**
 * The kanban board: positions of cards inside the columns. `ApplicationsModule` imports
 * it to keep `board_order` dense when cards are created and deleted.
 */
@Module({
  providers: [BoardOrderService],
  exports: [BoardOrderService],
})
export class BoardModule {}
