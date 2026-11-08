import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import type { BoardResponseDto } from './dto/board-response.dto.js';
import { BoardMapper } from './mappers/board.mapper.js';

/**
 * Reads the kanban board of a user. Moving and creating cards, which change the
 * positions, belong to `ApplicationsService` and `BoardPositionService`.
 */
@Injectable()
export class BoardService {
  constructor(
    @InjectRepository(Application)
    private readonly applications: Pick<Repository<Application>, 'find'>,
    private readonly mapper: BoardMapper,
  ) {}

  /**
   * Returns every card of the user, grouped into one column per status.
   *
   * It runs one query for the whole board, so the query count does not grow with the
   * number of cards. This is the documented exception to bounded lists: the board loads
   * all cards at once (see `apps/api/docs/board.md`). The query selects only the card
   * columns, so `notes` is never read. The columns are built by iterating
   * `ApplicationStatus`, so their order never depends on the database's enum order, and
   * a status without cards gets an empty column.
   *
   * @param userId - The authenticated user; only their cards are returned.
   * @returns Six columns in board order; the cards of a column are sorted by `board_order`.
   */
  async getBoard(userId: string): Promise<BoardResponseDto> {
    const applications = await this.applications.find({
      where: { userId },
      select: {
        id: true,
        company: true,
        role: true,
        nextStepAt: true,
        nextStepLabel: true,
        status: true,
        boardOrder: true,
      },
      order: { status: 'ASC', boardOrder: 'ASC' },
    });

    const columns = Object.values(ApplicationStatus).map((status) =>
      this.mapper.toColumn(
        status,
        applications.filter((application) => application.status === status),
      ),
    );
    return this.mapper.toResponse(columns);
  }
}
