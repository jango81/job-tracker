import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { BoardLockService } from '@/board/board-lock.service.js';
import { BoardPositionService } from '@/board/board-position.service.js';
import { CompanyNameMatcher } from '@/common/utils/company-name-matcher.js';
import { LogoAttacher } from '@/company-logos/logo-attacher.js';
import { DEFAULT_APPLICATION_STATUS } from './applications.constants.js';
import type { ApplicationDetailResponseDto } from './dto/application-detail-response.dto.js';
import type { ApplicationResponseDto } from './dto/application-response.dto.js';
import type { CreateApplicationDto } from './dto/create-application.dto.js';
import type { MoveApplicationDto } from './dto/move-application.dto.js';
import type { StatusHistoryResponseDto } from './dto/status-history-response.dto.js';
import type { UpdateApplicationDto } from './dto/update-application.dto.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import type { ApplicationStatus } from './enums/application-status.enum.js';
import { ApplicationNotFoundException } from './exceptions/application-not-found.exception.js';
import type { ApplicationChanges } from './interfaces/application-changes.interface.js';
import { ApplicationMapper } from './mappers/application.mapper.js';
import { StatusHistoryMapper } from './mappers/status-history.mapper.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/**
 * Job applications of the authenticated user: the cards of the kanban board. Every
 * board write runs in one transaction that first takes the user's board lock
 * (`BoardLockService.lock`). Events are logged with ids only, never with
 * company names, links or notes.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Application)
    private readonly applications: Pick<
      Repository<Application>,
      'findOneBy' | 'update'
    >,
    private readonly boardLock: BoardLockService,
    private readonly boardPosition: BoardPositionService,
    private readonly mapper: ApplicationMapper,
    @InjectRepository(StatusHistoryEntry)
    private readonly history: Pick<Repository<StatusHistoryEntry>, 'find'>,
    private readonly historyMapper: StatusHistoryMapper,
    private readonly recruiterContacts: RecruiterContactsService,
    private readonly logoAttacher: LogoAttacher,
    private readonly companyMatcher: CompanyNameMatcher,
  ) {}

  /**
   * Creates an application at the end of its column (`wishlist` when no status is
   * given) and writes its first status history entry (`null` to the status), in one
   * transaction. A `logoDraftId` is attached before the transaction, so no board lock is held
   * during the upload; a logo that cannot be attached leaves the application without one.
   *
   * @param userId - The authenticated user, owner of the new application.
   * @param dto - Validated request body.
   * @returns The created application.
   * @throws ResourceNotFoundException when the user's account no longer exists (it was
   *   deleted after the access token was issued).
   */
  async create(
    userId: string,
    dto: CreateApplicationDto,
  ): Promise<ApplicationResponseDto> {
    const status = dto.status ?? DEFAULT_APPLICATION_STATUS;
    const logoKey = dto.logoDraftId
      ? await this.logoAttacher.attach(userId, dto.logoDraftId)
      : null;
    const application = await this.dataSource.transaction(async (manager) => {
      await this.boardLock.lock(manager, userId);
      const position = await this.boardPosition.nextPosition(
        manager,
        userId,
        status,
      );
      const id = await this.insertApplication(manager, userId, dto, {
        status,
        position,
        logoKey,
      });
      await this.recordStatusChange(manager, id, null, status);
      return manager.findOneByOrFail(Application, { id });
    });
    this.logger.log({
      msg: 'application created',
      applicationId: application.id,
      userId,
      status,
    });
    return this.mapper.toResponse(application);
  }

  /**
   * Returns one application of the user with its recruiter contacts, oldest first. A
   * missing application and another user's application give the same exception, so
   * the response never reveals which it is. The ownership check runs first, so the
   * contacts of a missing or another user's application are never queried; the
   * contact query is scoped to the owner as well.
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @returns The application with its contacts.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   */
  async findOne(
    userId: string,
    id: string,
  ): Promise<ApplicationDetailResponseDto> {
    const application = await this.findOwned(userId, id);
    const contacts = await this.recruiterContacts.listForApplication(
      userId,
      id,
    );
    return this.mapper.toDetailResponse(application, contacts);
  }

  /**
   * Changes the fields present in the body; omitted fields stay as they are and `null`
   * clears a nullable field. Status and board position are never touched here (only a
   * move changes them), and the write is a column-level `UPDATE` scoped by owner, so it
   * cannot overwrite a concurrent move. `updated_at` is set by the update. `logoUrl: null`
   * removes the logo; a `company` that does not match the stored one removes it too (see
   * `changesFor`).
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @param dto - Validated request body; an empty body changes nothing.
   * @returns The application after the change.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   */
  async update(
    userId: string,
    id: string,
    dto: UpdateApplicationDto,
  ): Promise<ApplicationResponseDto> {
    const changes = await this.changesFor(userId, id, dto);
    const fields = Object.keys(changes);
    if (fields.length === 0) {
      // TypeORM rejects an UPDATE without columns; an empty PATCH is a plain read.
      return this.mapper.toResponse(await this.findOwned(userId, id));
    }
    const result = await this.applications.update({ id, userId }, changes);
    if (result.affected === 0) {
      throw new ApplicationNotFoundException();
    }
    this.logger.log({
      msg: 'application updated',
      applicationId: id,
      userId,
      fields,
    });
    return this.mapper.toResponse(await this.findOwned(userId, id));
  }

  /**
   * Deletes an application and closes the gap it leaves in its column, in one
   * transaction under the user's board lock. Its status history is deleted with it
   * (`ON DELETE CASCADE`).
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   * @throws ResourceNotFoundException when the user's account no longer exists.
   */
  async remove(userId: string, id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.boardLock.lock(manager, userId);
      const application = await manager.findOneBy(Application, { id, userId });
      if (application === null) {
        throw new ApplicationNotFoundException();
      }
      await manager.delete(Application, { id, userId });
      await this.boardPosition.closeGap(
        manager,
        userId,
        application.status,
        application.position,
      );
    });
    this.logger.log({ msg: 'application deleted', applicationId: id, userId });
  }

  /**
   * Moves an application to a column and a position, in one transaction under the
   * user's board lock. `BoardPositionService.moveCard` renumbers the columns it touches;
   * a change of column also writes one status history entry. A move inside a column
   * and a move to the position the card already has write no history, and the latter
   * writes nothing at all.
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @param dto - Validated request body: the target column and the final position.
   * @returns The application after the move.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   * @throws ResourceNotFoundException when the user's account no longer exists.
   */
  async move(
    userId: string,
    id: string,
    dto: MoveApplicationDto,
  ): Promise<ApplicationResponseDto> {
    const { fromStatus, moved } = await this.dataSource.transaction(
      async (manager) => {
        await this.boardLock.lock(manager, userId);
        const application = await manager.findOneBy(Application, {
          id,
          userId,
        });
        if (application === null) {
          throw new ApplicationNotFoundException();
        }
        await this.boardPosition.moveCard(
          manager,
          userId,
          application,
          dto.status,
          dto.position,
        );
        if (dto.status !== application.status) {
          await this.recordStatusChange(
            manager,
            id,
            application.status,
            dto.status,
          );
        }
        return {
          fromStatus: application.status,
          moved: await manager.findOneByOrFail(Application, { id, userId }),
        };
      },
    );
    this.logger.log({
      msg: 'application moved',
      applicationId: id,
      userId,
      fromStatus,
      toStatus: moved.status,
      position: moved.position,
    });
    return this.mapper.toResponse(moved);
  }

  /**
   * Returns the status history of one application of the user, oldest change first.
   * The ownership check runs first, so the history of a missing or another user's
   * application is never queried; the history query is scoped to the owner as well, so
   * it cannot return another user's rows even if the first check is ever changed. The
   * list is not paginated: it grows only with user-driven column changes of one card.
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @returns The history entries in chronological order; the first has no `fromStatus`.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   */
  async getHistory(
    userId: string,
    id: string,
  ): Promise<StatusHistoryResponseDto> {
    await this.findOwned(userId, id);
    const entries = await this.history.find({
      where: { applicationId: id, application: { userId } },
      order: { changedAt: 'ASC' },
    });
    return this.historyMapper.toResponse(entries);
  }

  /** Loads an application of the user, or throws when it is missing or not owned. */
  private async findOwned(userId: string, id: string): Promise<Application> {
    const application = await this.applications.findOneBy({ id, userId });
    if (application === null) {
      throw new ApplicationNotFoundException();
    }
    return application;
  }

  /**
   * Builds the column values of a PATCH. A new company that does not match the stored one
   * clears the logo. The stored company is read only when the body has `company`, and the
   * read is scoped by owner, so another user's application is still a `404`.
   *
   * Known limit: the comparison is with the company stored now, not with the first one. A
   * chain of small changes can keep the logo for a different company: "Acme Bank" to "Acme"
   * keeps it, and so does "Acme" to "Acme Foods". The user can remove the logo with
   * `logoUrl: null`.
   *
   * @param userId - The authenticated user.
   * @param id - Application id.
   * @param dto - Validated update body.
   * @returns The column values to write.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   */
  private async changesFor(
    userId: string,
    id: string,
    dto: UpdateApplicationDto,
  ): Promise<ApplicationChanges> {
    const changes = this.mapper.toChanges(dto);
    if (dto.company !== undefined) {
      const stored = await this.findOwned(userId, id);
      if (
        stored.logoKey !== null &&
        !this.companyMatcher.matches(stored.company, dto.company)
      ) {
        changes.logoKey = null;
      }
    }
    return changes;
  }

  /**
   * Inserts a new application row and returns its id; unset fields become `null`.
   *
   * @param placement - The column, the position and the logo key (`null` for no logo).
   */
  private async insertApplication(
    manager: EntityManager,
    userId: string,
    dto: CreateApplicationDto,
    placement: {
      readonly status: ApplicationStatus;
      readonly position: number;
      readonly logoKey: string | null;
    },
  ): Promise<string> {
    const id = randomUUID();
    await manager.insert(Application, {
      id,
      userId,
      ...this.mapper.toNewApplication(dto),
      ...placement,
    });
    return id;
  }

  /**
   * Writes one status history entry; `fromStatus` is `null` for a new application.
   * `changed_at` is set to `clock_timestamp()` and not left to the column default
   * `now()`: `now()` is the start of the transaction, taken before the board lock was
   * granted, so two concurrent moves of one card could get timestamps in the opposite
   * order of how they were applied. `clock_timestamp()` runs after the lock, so history
   * sorted by `changed_at` follows the order in which the moves were applied.
   */
  private async recordStatusChange(
    manager: EntityManager,
    applicationId: string,
    fromStatus: ApplicationStatus | null,
    toStatus: ApplicationStatus,
  ): Promise<void> {
    await manager.insert(StatusHistoryEntry, {
      id: randomUUID(),
      applicationId,
      fromStatus,
      toStatus,
      changedAt: () => 'clock_timestamp()',
    });
  }
}
