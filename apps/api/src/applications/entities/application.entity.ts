import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import {
  APPLICATION_STATUS_ENUM_NAME,
  APPLICATIONS_BOARD_ORDER_CHECK,
  APPLICATIONS_BOARD_POSITION_UNIQUE_CONSTRAINT,
  APPLICATIONS_COMPANY_CHECK,
  APPLICATIONS_ROLE_CHECK,
  APPLICATIONS_USER_FOREIGN_KEY,
  APPLICATIONS_VACANCY_URL_CHECK,
  COMPANY_MAX_LENGTH,
  DEFAULT_APPLICATION_STATUS,
  NEXT_STEP_LABEL_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  ROLE_MAX_LENGTH,
  VACANCY_URL_MAX_LENGTH,
} from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/**
 * A job application of one user: a card on the kanban board. Internal only: never
 * returned from the API. Deleting the user deletes its applications.
 *
 * Positions are unique per user and column (`user_id`, `status`, `board_order`); the
 * constraint is `DEFERRABLE INITIALLY IMMEDIATE`, so a reordering transaction may defer
 * it to commit with `SET CONSTRAINTS ... DEFERRED`.
 */
@Entity({ name: 'applications' })
@Unique(
  APPLICATIONS_BOARD_POSITION_UNIQUE_CONSTRAINT,
  ['userId', 'status', 'boardOrder'],
  { deferrable: 'INITIALLY IMMEDIATE' },
)
@Check(APPLICATIONS_BOARD_ORDER_CHECK, `"board_order" >= 0`)
@Check(APPLICATIONS_COMPANY_CHECK, `btrim("company") <> ''`)
@Check(APPLICATIONS_ROLE_CHECK, `btrim("role") <> ''`)
@Check(APPLICATIONS_VACANCY_URL_CHECK, `"vacancy_url" ~* '^https?://'`)
export class Application {
  /**
   * Assigned by the app so the id is known before the insert; the database default
   * `gen_random_uuid()` is only a fallback.
   */
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_applications',
  })
  id: string;

  /**
   * Owner of the application. The foreign key names the `User` entity instead of
   * importing it, so this module does not depend on the internal files of the users
   * module. No separate index: the unique constraint leads with `user_id`.
   */
  @Column({ name: 'user_id', type: 'uuid' })
  @ForeignKey('User', {
    name: APPLICATIONS_USER_FOREIGN_KEY,
    onDelete: 'CASCADE',
  })
  userId: string;

  /** Company name, 1-200 characters, not blank. */
  @Column({ type: 'varchar', length: COMPANY_MAX_LENGTH })
  company: string;

  /** Role (vacancy title), 1-200 characters, not blank. */
  @Column({ type: 'varchar', length: ROLE_MAX_LENGTH })
  role: string;

  /** Link to the vacancy, http or https only; `null` when not given. */
  @Column({
    name: 'vacancy_url',
    type: 'varchar',
    length: VACANCY_URL_MAX_LENGTH,
    nullable: true,
  })
  vacancyUrl: string | null;

  /** Hiring stage: the board column of the card. */
  @Column({
    type: 'enum',
    enum: ApplicationStatus,
    enumName: APPLICATION_STATUS_ENUM_NAME,
    default: DEFAULT_APPLICATION_STATUS,
  })
  status: ApplicationStatus;

  /** Zero-based position of the card in its column. */
  @Column({ name: 'board_order', type: 'integer' })
  boardOrder: number;

  /** Free-text notes, at most 10000 characters; `null` when empty. */
  @Column({
    type: 'varchar',
    length: NOTES_MAX_LENGTH,
    nullable: true,
  })
  notes: string | null;

  /** When the next step happens; `null` when none is planned. */
  @Column({ name: 'next_step_at', type: 'timestamptz', nullable: true })
  nextStepAt: Date | null;

  /** What the next step is, at most 200 characters; `null` when not given. */
  @Column({
    name: 'next_step_label',
    type: 'varchar',
    length: NEXT_STEP_LABEL_MAX_LENGTH,
    nullable: true,
  })
  nextStepLabel: string | null;

  /** When the application was created. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** When the application was last changed. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
