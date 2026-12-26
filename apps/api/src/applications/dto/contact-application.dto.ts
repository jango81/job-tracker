import { ApiProperty } from '@nestjs/swagger';
import { APPLICATION_LIMITS } from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/**
 * The application a contact is linked to, as shown in the contacts list. It carries only
 * what the list needs: never the application notes, the owner id or the vacancy link.
 */
export class ContactApplicationDto {
  /** Application id. */
  @ApiProperty({
    format: 'uuid',
    example: '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d',
  })
  id: string;

  /** Company name. */
  @ApiProperty({
    maxLength: APPLICATION_LIMITS.companyMaxLength,
    example: 'Acme Corp',
  })
  company: string;

  /** Role (vacancy title). */
  @ApiProperty({
    maxLength: APPLICATION_LIMITS.roleMaxLength,
    example: 'Backend Developer',
  })
  role: string;

  /** Hiring stage of the application. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    example: ApplicationStatus.INTERVIEW,
  })
  status: ApplicationStatus;
}
