import { ApiProperty } from '@nestjs/swagger';
import { ContactApplicationDto } from './contact-application.dto.js';
import { RecruiterContactResponseDto } from './recruiter-contact-response.dto.js';

/**
 * One row of the contacts list: a recruiter contact with the application it belongs to.
 * A person linked to two applications appears as two items.
 */
export class ContactListItemDto extends RecruiterContactResponseDto {
  /** The application this contact belongs to. */
  @ApiProperty({ type: () => ContactApplicationDto })
  application: ContactApplicationDto;
}
