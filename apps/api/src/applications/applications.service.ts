import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ResourceNotFoundException } from '@/exceptions/generic/resource-not-found.exception.js';
import { UsersService } from '@/users/users.service.js';
import { DEFAULT_APPLICATION_STATUS } from './applications.constants.js';
import { BoardOrderService } from './board-order.service.js';
import type { ApplicationResponseDto } from './dto/application-response.dto.js';
import type { CreateApplicationDto } from './dto/create-application.dto.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import type { ApplicationStatus } from './enums/application-status.enum.js';
import { ApplicationMapper } from './mappers/application.mapper.js';

/**
 * Job applications of the authenticated user: the cards of the kanban board. Every
 * board write runs in one transaction that first takes the user's board lock
 * (`UsersService.lockForBoardChange`). Events are logged with ids only, never with
 * company names, links or notes.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly boardOrder: BoardOrderService,
    private readonly mapper: ApplicationMapper,
  ) {}

  /**
   * Creates an application at the end of its column (`wishlist` when no status is
   * given) and writes its first status history entry (`null` to the status), in one
   * transaction.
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
    const application = await this.dataSource.transaction(async (manager) => {
      await this.lockBoard(manager, userId);
      const boardOrder = await this.boardOrder.nextPosition(
        manager,
        userId,
        status,
      );
      const id = await this.insertApplication(
        manager,
        userId,
        dto,
        status,
        boardOrder,
      );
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
   * Takes the user's board lock; it must be the first statement of every board write.
   *
   * @throws ResourceNotFoundException when the user no longer exists.
   */
  private async lockBoard(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    if (!(await this.users.lockForBoardChange(manager, userId))) {
      throw new ResourceNotFoundException('The account no longer exists.');
    }
  }

  /** Inserts a new application row and returns its id; unset fields become `null`. */
  private async insertApplication(
    manager: EntityManager,
    userId: string,
    dto: CreateApplicationDto,
    status: ApplicationStatus,
    boardOrder: number,
  ): Promise<string> {
    const id = randomUUID();
    await manager.insert(Application, {
      id,
      userId,
      company: dto.company,
      role: dto.role,
      vacancyUrl: dto.vacancyUrl ?? null,
      status,
      boardOrder,
      nextStepAt: dto.nextStepAt ? new Date(dto.nextStepAt) : null,
      nextStepLabel: dto.nextStepLabel ?? null,
      notes: dto.notes ?? null,
    });
    return id;
  }

  /** Writes one status history entry; `fromStatus` is `null` for a new application. */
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
    });
  }
}
