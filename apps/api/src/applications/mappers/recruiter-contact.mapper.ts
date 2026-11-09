import { Injectable } from '@nestjs/common';
import type { CreateRecruiterContactDto } from '../dto/create-recruiter-contact.dto.js';
import { RecruiterContactResponseDto } from '../dto/recruiter-contact-response.dto.js';
import type { UpdateRecruiterContactDto } from '../dto/update-recruiter-contact.dto.js';
import type { RecruiterContact } from '../entities/recruiter-contact.entity.js';
import type { NewRecruiterContactValues } from '../interfaces/new-recruiter-contact-values.interface.js';
import type { RecruiterContactChanges } from '../interfaces/recruiter-contact-changes.interface.js';

/**
 * Editable fields of an update body, copied as is. The list must name every editable
 * field: a field missing here is silently ignored on update.
 */
const EDITABLE_FIELDS = [
  'name',
  'email',
  'phone',
  'profileUrl',
  'note',
] as const satisfies readonly (keyof RecruiterContactChanges &
  keyof UpdateRecruiterContactDto)[];

/** Maps between the internal `RecruiterContact` entity and its DTOs. */
@Injectable()
export class RecruiterContactMapper {
  /**
   * Copies only the public fields, so a new entity column never leaks by accident.
   *
   * @param contact - The stored contact.
   * @returns The DTO sent to the client; it never contains the application id.
   */
  toResponse(contact: RecruiterContact): RecruiterContactResponseDto {
    const dto = new RecruiterContactResponseDto();
    dto.id = contact.id;
    dto.name = contact.name;
    dto.email = contact.email;
    dto.phone = contact.phone;
    dto.profileUrl = contact.profileUrl;
    dto.note = contact.note;
    dto.createdAt = contact.createdAt;
    dto.updatedAt = contact.updatedAt;
    return dto;
  }

  /**
   * Turns a create body into the column values it provides. Optional fields that were
   * omitted or sent as `null` become `null`.
   *
   * @param dto - Validated create body.
   * @returns The values to insert, without `id` and `applicationId`.
   */
  toNewContact(dto: CreateRecruiterContactDto): NewRecruiterContactValues {
    return {
      name: dto.name,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      profileUrl: dto.profileUrl ?? null,
      note: dto.note ?? null,
    };
  }

  /**
   * Turns an update body into column values. Only properties present in the body are
   * included, and `null` is kept (it clears the field). Only the listed editable
   * fields are copied, so nothing outside the editable set can get in.
   *
   * @param dto - Validated update body.
   * @returns The values to write; empty when the body changes nothing.
   */
  toChanges(dto: UpdateRecruiterContactDto): RecruiterContactChanges {
    const changes: RecruiterContactChanges = {};
    for (const field of EDITABLE_FIELDS) {
      const value = dto[field];
      if (value !== undefined) {
        Object.assign(changes, { [field]: value });
      }
    }
    return changes;
  }
}
