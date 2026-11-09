import { PartialType } from '@nestjs/swagger';
import { CreateRecruiterContactDto } from './create-recruiter-contact.dto.js';

/**
 * Body of `PATCH /api/v1/applications/:id/contacts/:contactId`: any subset of the
 * create fields. An omitted field stays unchanged. `null` clears a nullable field
 * (`email`, `phone`, `profileUrl`, `note`, which keep their own `@IsOptional()`) and is
 * rejected for `name` (`skipNullProperties: false`). Unknown fields such as `id` or
 * `applicationId` are rejected by the global `ValidationPipe` (`forbidNonWhitelisted`).
 * An empty body is valid and changes nothing.
 */
export class UpdateRecruiterContactDto extends PartialType(
  CreateRecruiterContactDto,
  { skipNullProperties: false },
) {}
