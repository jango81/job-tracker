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
  APPLICATION_LIMITS,
  DEFAULT_APPLICATION_STATUS,
} from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import {
  APPLICATION_STATUS_ENUM_NAME,
  APPLICATIONS_COMPANY_CHECK,
  APPLICATIONS_LOGO_KEY_CHECK,
  APPLICATIONS_POSITION_CHECK,
  APPLICATIONS_POSITION_UNIQUE_CONSTRAINT,
  APPLICATIONS_ROLE_CHECK,
  APPLICATIONS_USER_FOREIGN_KEY,
  APPLICATIONS_VACANCY_URL_CHECK,
} from './application.constraints.js';

/**
 * A job application of one user: a card on the kanban board. Internal only: never
 * returned from the API. Deleting the user deletes its applications.
 *
 * Positions are unique per user and column (`user_id`, `status`, `position`); the
 * constraint is `DEFERRABLE INITIALLY IMMEDIATE`, so a reordering transaction may defer
 * it to commit with `SET CONSTRAINTS ... DEFERRED`.
 */
@Entity({ name: 'applications' })
@Unique(
  APPLICATIONS_POSITION_UNIQUE_CONSTRAINT,
  ['userId', 'status', 'position'],
  { deferrable: 'INITIALLY IMMEDIATE' },
)
@Check(APPLICATIONS_POSITION_CHECK, `"position" >= 0`)
@Check(APPLICATIONS_COMPANY_CHECK, `btrim("company") <> ''`)
@Check(APPLICATIONS_ROLE_CHECK, `btrim("role") <> ''`)
@Check(APPLICATIONS_VACANCY_URL_CHECK, `"vacancy_url" ~* '^https?://'`)
@Check(APPLICATIONS_LOGO_KEY_CHECK, `"logo_key" ~ '^[0-9a-f]{64}$'`)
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
  @Column({ type: 'varchar', length: APPLICATION_LIMITS.companyMaxLength })
  company: string;

  /** Role (vacancy title), 1-200 characters, not blank. */
  @Column({ type: 'varchar', length: APPLICATION_LIMITS.roleMaxLength })
  role: string;

  /** Link to the vacancy, http or https only; `null` when not given. */
  @Column({
    name: 'vacancy_url',
    type: 'varchar',
    length: APPLICATION_LIMITS.vacancyUrlMaxLength,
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
  @Column({ type: 'integer' })
  position: number;

  /** Free-text notes, at most 10000 characters; `null` when empty. */
  @Column({
    type: 'varchar',
    length: APPLICATION_LIMITS.notesMaxLength,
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
    length: APPLICATION_LIMITS.nextStepLabelMaxLength,
    nullable: true,
  })
  nextStepLabel: string | null;

  /**
   * SHA-256 hex of the stored company logo, 64 lowercase characters; `null` when the
   * application has no logo. The key is internal: responses carry the public address
   * `logoUrl` instead (see `LogoUrlBuilder`).
   */
  @Column({ name: 'logo_key', type: 'char', length: 64, nullable: true })
  logoKey: string | null;

  /** When the application was created. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** When the application was last changed. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
