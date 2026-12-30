import { Injectable } from '@nestjs/common';
import type { Application } from '@/applications/entities/application.entity.js';
import type { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';
import { BoardCardDto } from '../dto/board-card.dto.js';
import { BoardColumnDto } from '../dto/board-column.dto.js';
import { BoardResponseDto } from '../dto/board-response.dto.js';

/** Maps stored applications to the DTOs of the board. */
@Injectable()
export class BoardMapper {
  /** @param logoUrls - Builds the public address of a stored logo from its key. */
  constructor(private readonly logoUrls: LogoUrlBuilder) {}

  /**
   * Copies only the public card fields, so a new entity column never leaks by accident.
   *
   * @param application - The stored application.
   * @param contactCount - Number of contacts of the application.
   * @returns The card: no notes, link, owner id, logo key or position.
   */
  toCard(application: Application, contactCount: number): BoardCardDto {
    const card = new BoardCardDto();
    card.id = application.id;
    card.company = application.company;
    card.role = application.role;
    card.logoUrl = this.logoUrls.build(application.logoKey);
    card.nextStepAt = application.nextStepAt;
    card.nextStepLabel = application.nextStepLabel;
    card.contactCount = contactCount;
    return card;
  }

  /**
   * Builds one column from the applications of a status.
   *
   * @param status - The column.
   * @param applications - Applications of this status, already in column order.
   * @param contactCounts - Contacts per application id; a missing id means `0`.
   * @returns The column; its cards keep the order of `applications`.
   */
  toColumn(
    status: ApplicationStatus,
    applications: readonly Application[],
    contactCounts: ReadonlyMap<string, number>,
  ): BoardColumnDto {
    const column = new BoardColumnDto();
    column.status = status;
    column.cards = applications.map((application) =>
      this.toCard(application, contactCounts.get(application.id) ?? 0),
    );
    return column;
  }

  /**
   * Wraps the columns into the board response.
   *
   * @param columns - The columns, in column order.
   * @returns The board response.
   */
  toResponse(columns: BoardColumnDto[]): BoardResponseDto {
    const response = new BoardResponseDto();
    response.columns = columns;
    return response;
  }
}
