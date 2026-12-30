import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { API_VERSION } from '@/common/constants.js';
import { ClientSignal } from '@/common/decorators/client-signal.decorator.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { ApiProblemResponses } from '@/exceptions/decorators/api-problem-responses.decorator.js';
import { VACANCY_EXTRACTION_THROTTLE } from '@/throttling/throttling.constants.js';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import {
  AVAILABILITY_ROUTE,
  EXTRACT_ROUTE,
} from './vacancy-extraction.constants.js';
import { ExtractionAvailabilityResponseDto } from './dto/extraction-availability-response.dto.js';
import { ExtractVacancyDto } from './dto/extract-vacancy.dto.js';
import { VacancyExtractionResponseDto } from './dto/vacancy-extraction-response.dto.js';
import { VacancyExtractionResponseMapper } from './vacancy-extraction-response.mapper.js';
import { VacancyExtractionService } from './vacancy-extraction.service.js';

/**
 * Vacancy extraction: reads a vacancy from a link and returns a draft for the create form.
 * Nothing is saved in the database or in storage. Only the text of the page is sent to an
 * external AI service. The draft comes back to the caller; a company logo waits in Redis for
 * 24 hours, so that it can be attached when the application is saved.
 */
@ApiTags('applications')
@ApiBearerAuth()
@Controller({ path: APPLICATIONS_ROUTE, version: API_VERSION })
export class VacancyExtractionController {
  constructor(
    private readonly extraction: VacancyExtractionService,
    private readonly responses: VacancyExtractionResponseMapper,
  ) {}

  @Post(EXTRACT_ROUTE)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: VACANCY_EXTRACTION_THROTTLE })
  @ApiOperation({
    summary: 'Read a vacancy from a link',
    description:
      'Loads the public vacancy page, asks an AI model for the company, role and notes, and returns them as a draft. ' +
      'It saves nothing in the database or in storage: the client fills the create form and the user saves it. ' +
      'A company logo, when one is found, waits 24 hours in `logo.draftId` so that it can be attached on save. ' +
      "The page text is sent to an external AI service. An attempt of the caller's daily quota and one of the " +
      'application-wide daily attempts are used only when that text is sent. An attempt is returned when the model ' +
      'call fails or times out, up to 5 times a day per user; after that the attempt stays spent. It is not returned when ' +
      'the page holds no single vacancy. An unreadable page uses none. ' +
      'The server does not read pages that `robots.txt` forbids or that are internal addresses; ' +
      'both get the same 422 vacancy-page-unavailable answer as a dead link.',
  })
  @ApiOkResponse({ type: VacancyExtractionResponseDto })
  @ApiProblemResponses(400, 401, 422, 429, 503)
  async extract(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ExtractVacancyDto,
    @ClientSignal() signal: AbortSignal,
  ): Promise<VacancyExtractionResponseDto> {
    const outcome = await this.extraction.extract(user.userId, dto, signal);
    return this.responses.toExtractionResponse(outcome);
  }

  @Get(AVAILABILITY_ROUTE)
  @ApiOperation({
    summary: 'Get the vacancy extraction availability',
    description:
      "Tells whether vacancy extraction can be used, and the caller's daily quota. Status `disabled` when no AI model is configured " +
      '(quota is null), `unavailable-today` when the application-wide daily limit is used up, otherwise `available` ' +
      '(with `remaining: 0` when the caller has no attempts left). It changes nothing.',
  })
  @ApiOkResponse({ type: ExtractionAvailabilityResponseDto })
  @ApiProblemResponses(401, 429, 503)
  async availability(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ExtractionAvailabilityResponseDto> {
    const availability = await this.extraction.availability(user.userId);
    return this.responses.toAvailabilityResponse(availability);
  }
}
