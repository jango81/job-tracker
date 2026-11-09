import {
  Body,
  Controller,
  Delete,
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
import {
  RECRUITER_CONTACT_LIMITS,
  RECRUITER_CONTACTS_ROUTE,
} from './applications.constants.js';
import { CreateRecruiterContactDto } from './dto/create-recruiter-contact.dto.js';
import { RecruiterContactResponseDto } from './dto/recruiter-contact-response.dto.js';
import { UpdateRecruiterContactDto } from './dto/update-recruiter-contact.dto.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/** Documents the `:id` path parameter: the application the contacts belong to. */
const APPLICATION_ID_PARAM = {
  name: 'id',
  format: 'uuid',
  description: 'Application id.',
} as const;

/** Documents the `:contactId` path parameter. */
const CONTACT_ID_PARAM = {
  name: 'contactId',
  format: 'uuid',
  description: 'Contact id.',
} as const;

/** Recruiter contacts of one application of the authenticated user. */
@ApiTags('applications')
@ApiBearerAuth()
@Controller({ path: RECRUITER_CONTACTS_ROUTE, version: API_VERSION })
export class RecruiterContactsController {
  constructor(private readonly contacts: RecruiterContactsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a recruiter contact to an application',
    description:
      `Adds a contact to the application. An application has at most ${RECRUITER_CONTACT_LIMITS.maxPerApplication} ` +
      'contacts; one more returns ' +
      '409 conflict. A missing id and an application of another user both return 404 ' +
      'application-not-found.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiCreatedResponse({ type: RecruiterContactResponseDto })
  @ApiProblemResponses(400, 401, 404, 409, 429, 503)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateRecruiterContactDto,
  ): Promise<RecruiterContactResponseDto> {
    return this.contacts.create(user.userId, id, dto);
  }

  @Patch(':contactId')
  @ApiOperation({
    summary: 'Update a recruiter contact',
    description:
      'Changes only the fields present in the body; `null` clears an optional field and is rejected ' +
      'for `name`. An empty body changes nothing and returns the contact. A missing application and ' +
      'an application of another user return 404 application-not-found; a contact that is missing or ' +
      'belongs to another application returns 404 resource-not-found.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiParam(CONTACT_ID_PARAM)
  @ApiOkResponse({ type: RecruiterContactResponseDto })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('contactId', new ParseUUIDPipe()) contactId: string,
    @Body() dto: UpdateRecruiterContactDto,
  ): Promise<RecruiterContactResponseDto> {
    return this.contacts.update(user.userId, id, contactId, dto);
  }

  @Delete(':contactId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a recruiter contact',
    description:
      'Deletes the contact. A missing application and an application of another user return 404 ' +
      'application-not-found; a contact that is missing or belongs to another application returns ' +
      '404 resource-not-found.',
  })
  @ApiParam(APPLICATION_ID_PARAM)
  @ApiParam(CONTACT_ID_PARAM)
  @ApiNoContentResponse({ description: 'The contact was deleted.' })
  @ApiProblemResponses(400, 401, 404, 429, 503)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('contactId', new ParseUUIDPipe()) contactId: string,
  ): Promise<void> {
    return this.contacts.remove(user.userId, id, contactId);
  }
}
