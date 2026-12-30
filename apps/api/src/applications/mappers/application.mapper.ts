import { Injectable } from '@nestjs/common';
import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';
import { ApplicationDetailResponseDto } from '../dto/application-detail-response.dto.js';
import { ApplicationResponseDto } from '../dto/application-response.dto.js';
import type { CreateApplicationDto } from '../dto/create-application.dto.js';
import type { RecruiterContactResponseDto } from '../dto/recruiter-contact-response.dto.js';
import type { UpdateApplicationDto } from '../dto/update-application.dto.js';
import type { Application } from '../entities/application.entity.js';
import type { ApplicationChanges } from '../interfaces/application-changes.interface.js';
import type { NewApplicationValues } from '../interfaces/new-application-values.interface.js';

/**
 * Plain editable fields of an update body, copied as is. `nextStepAt` is converted
 * separately because it arrives as a string and is stored as a `Date`. The list must
 * name every plain editable field: a field missing here is silently ignored on update.
 */
const EDITABLE_FIELDS = [
  'company',
  'role',
  'vacancyUrl',
  'nextStepLabel',
  'notes',
] as const satisfies readonly Exclude<
  keyof ApplicationChanges & keyof UpdateApplicationDto,
  'nextStepAt'
>[];

/** Maps between the internal `Application` entity and its DTOs. */
@Injectable()
export class ApplicationMapper {
  /** @param logoUrls - Builds the public address of a stored logo from its key. */
  constructor(private readonly logoUrls: LogoUrlBuilder) {}

  /**
   * Copies only the public fields, so a new entity column never leaks by accident.
   *
   * @param application - The stored application.
   * @returns The DTO sent to the client; it never contains the owner id.
   */
  toResponse(application: Application): ApplicationResponseDto {
    return this.copyPublicFields(application, new ApplicationResponseDto());
  }

  /**
   * Builds the single-application view: the public fields plus the contacts.
   *
   * @param application - The stored application.
   * @param contacts - Its contacts, already mapped and in display order.
   * @returns The DTO of `GET /applications/:id`; it never contains the owner id.
   */
  toDetailResponse(
    application: Application,
    contacts: RecruiterContactResponseDto[],
  ): ApplicationDetailResponseDto {
    const dto = this.copyPublicFields(
      application,
      new ApplicationDetailResponseDto(),
    );
    dto.contacts = contacts;
    return dto;
  }

  /** Copies the public application fields onto `dto` and returns it. */
  private copyPublicFields<T extends ApplicationResponseDto>(
    application: Application,
    dto: T,
  ): T {
    dto.id = application.id;
    dto.company = application.company;
    dto.role = application.role;
    dto.vacancyUrl = application.vacancyUrl;
    dto.status = application.status;
    dto.position = application.position;
    dto.nextStepAt = application.nextStepAt;
    dto.nextStepLabel = application.nextStepLabel;
    dto.notes = application.notes;
    dto.logoUrl = this.logoUrls.build(application.logoKey);
    dto.createdAt = application.createdAt;
    dto.updatedAt = application.updatedAt;
    return dto;
  }

  /**
   * Turns a create body into the column values it provides. Optional fields that were
   * omitted or sent as `null` become `null`, and `nextStepAt` becomes a `Date`.
   *
   * @param dto - Validated create body.
   * @returns The values to insert, without `id`, `userId`, `status` and `position`.
   * @throws Error when `nextStepAt` is not a parseable date-time (a validation gap).
   */
  toNewApplication(dto: CreateApplicationDto): NewApplicationValues {
    return {
      company: dto.company,
      role: dto.role,
      vacancyUrl: dto.vacancyUrl ?? null,
      nextStepAt:
        dto.nextStepAt === undefined || dto.nextStepAt === null
          ? null
          : this.toNextStepAt(dto.nextStepAt),
      nextStepLabel: dto.nextStepLabel ?? null,
      notes: dto.notes ?? null,
    };
  }

  /**
   * Turns an update body into column values. Only properties present in the body are
   * included; `null` is kept (it clears the field) and `nextStepAt` becomes a `Date`.
   * Only the listed editable fields are copied, so nothing outside the editable set
   * can get in. A `null` `logoUrl` clears the logo key; a string never reaches here, the
   * DTO refuses it.
   *
   * @param dto - Validated update body.
   * @returns The values to write; empty when the body changes nothing.
   * @throws Error when `nextStepAt` is not a parseable date-time (a validation gap).
   */
  toChanges(dto: UpdateApplicationDto): ApplicationChanges {
    const changes: ApplicationChanges = {};
    for (const field of EDITABLE_FIELDS) {
      const value = dto[field];
      if (value !== undefined) {
        Object.assign(changes, { [field]: value });
      }
    }
    if (dto.nextStepAt !== undefined) {
      changes.nextStepAt =
        dto.nextStepAt === null ? null : this.toNextStepAt(dto.nextStepAt);
    }
    if (dto.logoUrl === null) {
      changes.logoKey = null;
    }
    return changes;
  }

  /**
   * Converts a validated `nextStepAt` string to a `Date`. JavaScript dates keep
   * milliseconds, so further fractional digits are dropped. The DTO accepts only
   * formats that parse, so the guard is unreachable; it fails fast with a plain error
   * (a 500 `internal-error`) instead of letting an Invalid Date reach PostgreSQL.
   *
   * @param value - RFC 3339 date-time accepted by `CreateApplicationDto`.
   * @returns The same moment as a `Date`.
   * @throws Error when the value does not parse to a valid date.
   */
  private toNextStepAt(value: string): Date {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error(
        'nextStepAt passed validation but is not a parseable date-time',
      );
    }
    return date;
  }
}
