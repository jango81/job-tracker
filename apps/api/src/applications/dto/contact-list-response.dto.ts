import { ApiProperty } from '@nestjs/swagger';
import { ContactListItemDto } from './contact-list-item.dto.js';

/**
 * Every recruiter contact of the user across all applications. The items are wrapped in
 * an object, not returned as a bare array, so pagination members can be added later
 * without breaking clients.
 */
export class ContactListResponseDto {
  /** Contacts, oldest first (by creation time, then id). */
  @ApiProperty({ type: () => [ContactListItemDto] })
  items: ContactListItemDto[];
}
