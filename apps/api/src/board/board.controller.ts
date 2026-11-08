import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { API_VERSION } from '@/common/constants.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { ApiProblemResponses } from '@/exceptions/decorators/api-problem-responses.decorator.js';
import { BOARD_ROUTE } from './board.constants.js';
import { BoardService } from './board.service.js';
import { BoardResponseDto } from './dto/board-response.dto.js';

/** The kanban board of the authenticated user. */
@ApiTags('board')
@ApiBearerAuth()
@Controller({ path: BOARD_ROUTE, version: API_VERSION })
export class BoardController {
  constructor(private readonly board: BoardService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the board',
    description:
      'Returns all cards of the caller in one response: exactly one column per status, in board ' +
      'order (`wishlist`, `applied`, `screening`, `interview`, `offer`, `rejected`). An empty ' +
      'column has an empty `cards` list. Cards are sorted by position, so the position of a ' +
      'card is its index in the list. A card is a summary (`id`, `company`, `role`, `nextStepAt`, ' +
      '`nextStepLabel`); read `GET /applications/:id` for the notes and the vacancy link. The ' +
      'board is not paginated.',
  })
  @ApiOkResponse({ type: BoardResponseDto })
  @ApiProblemResponses(401, 429, 503)
  getBoard(@CurrentUser() user: AuthenticatedUser): Promise<BoardResponseDto> {
    return this.board.getBoard(user.userId);
  }
}
