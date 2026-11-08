import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { APPLICATION_STATUS_ENUM_NAME } from './application.constraints.js';
import { Application } from './application.entity.js';
import {
  STATUS_HISTORY_APPLICATION_CHANGED_AT_INDEX,
  STATUS_HISTORY_APPLICATION_FOREIGN_KEY,
} from './status-history.constraints.js';

/**
 * One status change of an application, kept for its history. The first entry of an
 * application has no `fromStatus` (created in `toStatus`). Internal only: never
 * returned from the API. Deleting the application deletes its history.
 */
@Entity({ name: 'status_history' })
@Index(STATUS_HISTORY_APPLICATION_CHANGED_AT_INDEX, [
  'applicationId',
  'changedAt',
])
export class StatusHistoryEntry {
  /**
   * Assigned by the app so the id is known before the insert; the database default
   * `gen_random_uuid()` is only a fallback.
   */
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_status_history',
  })
  id: string;

  /** The application whose status changed. No separate index: the composite index leads with it. */
  @Column({ name: 'application_id', type: 'uuid' })
  @ForeignKey(() => Application, {
    name: STATUS_HISTORY_APPLICATION_FOREIGN_KEY,
    onDelete: 'CASCADE',
  })
  applicationId: string;

  /**
   * Read-only handle on the owning application, used only to scope queries by its
   * `userId` (`where: { application: { userId } }`). It shares the `application_id`
   * column and creates no constraint of its own: the foreign key above is the only one.
   * Never loaded or set by the app.
   */
  @ManyToOne(() => Application, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'application_id' })
  application?: Relation<Application>;

  /** Status before the change; `null` for the entry written on creation. */
  @Column({
    name: 'from_status',
    type: 'enum',
    enum: ApplicationStatus,
    enumName: APPLICATION_STATUS_ENUM_NAME,
    nullable: true,
  })
  fromStatus: ApplicationStatus | null;

  /** Status after the change. */
  @Column({
    name: 'to_status',
    type: 'enum',
    enum: ApplicationStatus,
    enumName: APPLICATION_STATUS_ENUM_NAME,
  })
  toStatus: ApplicationStatus;

  /** When the status changed. */
  @CreateDateColumn({ name: 'changed_at', type: 'timestamptz' })
  changedAt: Date;
}
