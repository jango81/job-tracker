import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { API_VERSION } from '@/common/constants.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { ApiProblemResponses } from '@/exceptions/decorators/api-problem-responses.decorator.js';
import { APPLICATIONS_ROUTE } from './applications.constants.js';
import { ApplicationsService } from './applications.service.js';
import { ApplicationResponseDto } from './dto/application-response.dto.js';
import { CreateApplicationDto } from './dto/create-application.dto.js';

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
      'and records its first status history entry. Returns 404 resource-not-found when the account ' +
      'was deleted after the access token was issued.',
  })
  @ApiCreatedResponse({ type: ApplicationResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateApplicationDto,
  ): Promise<ApplicationResponseDto> {
    return this.applications.create(user.userId, dto);
  }
}
