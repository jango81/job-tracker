import { ApiProperty } from '@nestjs/swagger';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { BoardCardDto } from './board-card.dto.js';

/** One board column: a hiring stage and its cards. */
export class BoardColumnDto {
  /** Hiring stage of the column. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    example: ApplicationStatus.APPLIED,
  })
  status: ApplicationStatus;

  /** Cards of the column, top to bottom; the position of a card is its index. */
  @ApiProperty({ type: () => [BoardCardDto] })
  cards: BoardCardDto[];
}
