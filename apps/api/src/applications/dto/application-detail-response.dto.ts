import { ApiProperty } from '@nestjs/swagger';
import { ApplicationResponseDto } from './application-response.dto.js';
import { RecruiterContactResponseDto } from './recruiter-contact-response.dto.js';

/**
 * Public view of one application with its recruiter contacts, returned only by
 * `GET /api/v1/applications/:id`. Create, update and move return the plain
 * `ApplicationResponseDto`.
 */
export class ApplicationDetailResponseDto extends ApplicationResponseDto {
  /** Contacts of the application, oldest first; empty when there are none. */
  @ApiProperty({ type: [RecruiterContactResponseDto] })
  contacts: RecruiterContactResponseDto[];
}
