import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import type { BoardResponseDto } from './dto/board-response.dto.js';
import type { ContactCountRow } from './interfaces/contact-count-row.interface.js';
import { BoardMapper } from './mappers/board.mapper.js';

/**
 * Reads the kanban board of a user. Moving and creating cards, which change the
 * positions, belong to `ApplicationsService` and `BoardPositionService`.
 */
@Injectable()
export class BoardService {
  constructor(
    @InjectRepository(Application)
    private readonly applications: Pick<Repository<Application>, 'find'>,
    @InjectRepository(RecruiterContact)
    private readonly contacts: Pick<
      Repository<RecruiterContact>,
      'createQueryBuilder'
    >,
    private readonly mapper: BoardMapper,
  ) {}

  /**
   * Returns every card of the user, grouped into one column per status.
   *
   * It runs two queries for the whole board, the cards and their contact counts, so the
   * query count does not grow with the number of cards or contacts. This is the
   * documented exception to bounded lists: the board loads all cards at once (see
   * `apps/api/docs/board.md`). The card query selects only the card columns, so
   * `notes` is never read. The columns are built by iterating `ApplicationStatus`, so
   * their order never depends on the database's enum order, and a status without cards
   * gets an empty column.
   *
   * @param userId - The authenticated user; only their cards are returned.
   * @returns Six columns in column order; the cards of a column are sorted by `position`.
   */
  async getBoard(userId: string): Promise<BoardResponseDto> {
    const applications = await this.applications.find({
      where: { userId },
      select: {
        id: true,
        company: true,
        role: true,
        logoKey: true,
        nextStepAt: true,
        nextStepLabel: true,
        status: true,
        position: true,
      },
      order: { status: 'ASC', position: 'ASC' },
    });

    const contactCounts = await this.countContacts(userId);

    const columns = Object.values(ApplicationStatus).map((status) =>
      this.mapper.toColumn(
        status,
        applications.filter((application) => application.status === status),
        contactCounts,
      ),
    );
    return this.mapper.toResponse(columns);
  }

  /**
   * Counts the contacts of every application of the user in one grouped query. It is
   * scoped by the owner through the read-only `application` relation, so contacts of
   * other users are never counted. Applications without contacts have no row.
   *
   * @param userId - The authenticated user.
   * @returns Contacts per application id; only applications with contacts are present.
   */
  private async countContacts(userId: string): Promise<Map<string, number>> {
    const rows = await this.contacts
      .createQueryBuilder('contact')
      .innerJoin('contact.application', 'application')
      .select('contact.applicationId', 'applicationId')
      .addSelect('COUNT(*)::int', 'contactCount')
      .where('application.userId = :userId', { userId })
      .groupBy('contact.applicationId')
      .getRawMany<ContactCountRow>();
    return new Map(
      rows.map(({ applicationId, contactCount }) => [
        applicationId,
        contactCount,
      ]),
    );
  }
}
