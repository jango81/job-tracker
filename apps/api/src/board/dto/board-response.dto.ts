import { ApiProperty } from '@nestjs/swagger';
import { BoardColumnDto } from './board-column.dto.js';

/** The whole kanban board of the authenticated user. */
export class BoardResponseDto {
  /**
   * Exactly one column per status, in column order (`wishlist`, `applied`, `screening`,
   * `interview`, `offer`, `rejected`). A column without cards has an empty `cards` list.
   */
  @ApiProperty({ type: () => [BoardColumnDto] })
  columns: BoardColumnDto[];
}
