import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { API_VERSION } from '@/common/constants.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { ApiProblemResponses } from '@/exceptions/decorators/api-problem-responses.decorator.js';
import { APPLICATIONS_ROUTE } from './applications.constants.js';
import { ApplicationsService } from './applications.service.js';
import { ApplicationDetailResponseDto } from './dto/application-detail-response.dto.js';
import { ApplicationResponseDto } from './dto/application-response.dto.js';
import { CreateApplicationDto } from './dto/create-application.dto.js';
import { MoveApplicationDto } from './dto/move-application.dto.js';
import { StatusHistoryResponseDto } from './dto/status-history-response.dto.js';
import { UpdateApplicationDto } from './dto/update-application.dto.js';

/** Documents the `:id` path parameter of the single-application routes. */
const APPLICATION_ID_PARAM = {
  name: 'id',
  format: 'uuid',
  description: 'Application id.',
} as const;

/** Job applications of the authenticated user (the cards of the kanban board). */
@ApiTags('applications')
@ApiBearerAuth()
@Controller({ path: APPLICATIONS_ROUTE, version: API_VERSION })
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an application',
    description:
      'Creates an application at the end of the chosen board column (`wishlist` when `status` is omitted) ' +
      'and records its first status history entry. A `logoDraftId` from the vacancy autofill attaches its ' +
      'waiting logo; a logo that cannot be attached saves the application without one. Returns 404 ' +
      'resource-not-found when the account was deleted after the access token was issued.',
  })
  @ApiCreatedResponse({ type: ApplicationResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateApplicationDto,
  ): Promise<ApplicationResponseDto> {
    return this.applications.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get an application',
    description:
      'Returns one application of the caller with its recruiter contacts (`contacts`, oldest first, ' +
      'empty when there are none). A missing id and an application of another user both return ' +
      '404 application-not-found with the same body.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiOkResponse({ type: ApplicationDetailResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ApplicationDetailResponseDto> {
    return this.applications.findOne(user.userId, id);
  }

  @Get(':id/history')
  @ApiOperation({
    summary: 'Get the status history of an application',
    description:
      'Returns every status change of the application, oldest first, as `{ items }`. The first entry ' +
      'has a null `fromStatus` (the application was created in `toStatus`). The list is not paginated. ' +
      'A missing id and an application of another user both return 404 application-not-found ' +
      'with the same body.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiOkResponse({ type: StatusHistoryResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  getHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StatusHistoryResponseDto> {
    return this.applications.getHistory(user.userId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update an application',
    description:
      'Changes only the fields present in the body; `null` clears an optional field. ' +
      'The status and the board position change only by moving the card (`PATCH /applications/:id/move`), ' +
      'so `status` and `position` are rejected. `logoUrl: null` removes the company logo; any string is rejected. ' +
      'A new `company` that names another company removes the logo; a changed legal form, or added or dropped trailing words, keeps it. An empty body changes nothing ' +
      'and returns the application.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiOkResponse({ type: ApplicationResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateApplicationDto,
  ): Promise<ApplicationResponseDto> {
    return this.applications.update(user.userId, id, dto);
  }

  @Patch(':id/move')
  @ApiOperation({
    summary: 'Move an application',
    description:
      'Puts the card in the given column at the given final zero-based position, renumbers the ' +
      'cards of the columns it touches and, when the column changes, records one status history ' +
      'entry, all in one transaction. A position past the end of the column places the card last; ' +
      'negative and fractional positions are rejected. The request states the target, not a delta, ' +
      'so repeating it changes nothing. A missing id and an application of another user both ' +
      'return 404 application-not-found; 404 resource-not-found is returned when the account was ' +
      'deleted after the access token was issued.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiOkResponse({ type: ApplicationResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MoveApplicationDto,
  ): Promise<ApplicationResponseDto> {
    return this.applications.move(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an application',
    description:
      'Deletes the application and its status history. The cards below it in the same column ' +
      'move up by one, so positions stay 0..n-1. A missing id and an application of another ' +
      'user both return 404 application-not-found; 404 resource-not-found is returned when the ' +
      'account was deleted after the access token was issued.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiNoContentResponse({ description: 'The application was deleted.' })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.applications.remove(user.userId, id);
  }
}
