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
import { CONTACTS_ROUTE } from './applications.constants.js';
import { ContactListResponseDto } from './dto/contact-list-response.dto.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/** Every recruiter contact of the authenticated user, across all applications. */
@ApiTags('contacts')
@ApiBearerAuth()
@Controller({ path: CONTACTS_ROUTE, version: API_VERSION })
export class ContactsController {
  constructor(private readonly contacts: RecruiterContactsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the contacts of all applications',
    description:
      'Returns every recruiter contact of the caller across all applications, including the ' +
      'applications with status `rejected`. A person linked to two applications appears twice, ' +
      'once per application. Items are sorted oldest first (by creation time, then by id). Each ' +
      'item is a contact with its application summary (`id`, `company`, `role`, `status`). The ' +
      'list is not paginated, and it never contains application notes; read ' +
      '`GET /applications/:id` for those. A user without contacts gets an empty `items` list.',
  })
  @ApiOkResponse({ type: ContactListResponseDto })
  @ApiProblemResponses(401, 429, 503)
  listContacts(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ContactListResponseDto> {
    return this.contacts.listForUser(user.userId);
  }
}
