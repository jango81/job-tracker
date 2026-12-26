import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { RECRUITER_CONTACT_LIMITS } from '../applications.constants.js';
import { Application } from './application.entity.js';
import {
  RECRUITER_CONTACTS_APPLICATION_CREATED_AT_INDEX,
  RECRUITER_CONTACTS_APPLICATION_FOREIGN_KEY,
  RECRUITER_CONTACTS_NAME_CHECK,
  RECRUITER_CONTACTS_PROFILE_URL_CHECK,
} from './recruiter-contact.constraints.js';

/**
 * A recruiter or another contact person of an application. Never returned from the
 * API as is: responses are built by a mapper. Deleting the application deletes its
 * contacts. Changing a contact does not touch the application's `updated_at`.
 */
@Entity({ name: 'recruiter_contacts' })
@Index(RECRUITER_CONTACTS_APPLICATION_CREATED_AT_INDEX, [
  'applicationId',
  'createdAt',
])
@Check(RECRUITER_CONTACTS_NAME_CHECK, `btrim("name") <> ''`)
@Check(RECRUITER_CONTACTS_PROFILE_URL_CHECK, `"profile_url" ~* '^https?://'`)
export class RecruiterContact {
  /**
   * Assigned by the app so the id is known before the insert; the database default
   * `gen_random_uuid()` is only a fallback.
   */
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_recruiter_contacts',
  })
  id: string;

  /** The application the contact belongs to. No separate index: the composite index leads with it. */
  @Column({ name: 'application_id', type: 'uuid' })
  @ForeignKey(() => Application, {
    name: RECRUITER_CONTACTS_APPLICATION_FOREIGN_KEY,
    onDelete: 'CASCADE',
  })
  applicationId: string;

  /**
   * Read-only handle on the owning application. It is loaded only on purpose, with an
   * explicit `select`, by `RecruiterContactsService.listForUser`; other reads leave it
   * unloaded and use it only to scope queries by `userId`
   * (`where: { application: { userId } }`). The app never sets it. It shares the
   * `application_id` column and creates no constraint of its own: the foreign key above
   * is the only one.
   */
  @ManyToOne(() => Application, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'application_id' })
  application?: Relation<Application>;

  /** Name of the contact, 1-200 characters, not blank. */
  @Column({ type: 'varchar', length: RECRUITER_CONTACT_LIMITS.nameMaxLength })
  name: string;

  /** Email address, at most 254 characters; `null` when not given. */
  @Column({
    type: 'varchar',
    length: RECRUITER_CONTACT_LIMITS.emailMaxLength,
    nullable: true,
  })
  email: string | null;

  /** Phone number, at most 50 characters; `null` when not given. */
  @Column({
    type: 'varchar',
    length: RECRUITER_CONTACT_LIMITS.phoneMaxLength,
    nullable: true,
  })
  phone: string | null;

  /**
   * Link to a profile of the contact (for example LinkedIn), http or https only;
   * `null` when not given.
   */
  @Column({
    name: 'profile_url',
    type: 'varchar',
    length: RECRUITER_CONTACT_LIMITS.profileUrlMaxLength,
    nullable: true,
  })
  profileUrl: string | null;

  /** Free-text note about the contact, at most 2000 characters; `null` when empty. */
  @Column({
    type: 'varchar',
    length: RECRUITER_CONTACT_LIMITS.noteMaxLength,
    nullable: true,
  })
  note: string | null;

  /** When the contact was created. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** When the contact was last changed. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
