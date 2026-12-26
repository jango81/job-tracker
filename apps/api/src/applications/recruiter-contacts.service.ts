import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { RECRUITER_CONTACT_LIMITS } from './applications.constants.js';
import type { ContactListResponseDto } from './dto/contact-list-response.dto.js';
import type { CreateRecruiterContactDto } from './dto/create-recruiter-contact.dto.js';
import type { RecruiterContactResponseDto } from './dto/recruiter-contact-response.dto.js';
import type { UpdateRecruiterContactDto } from './dto/update-recruiter-contact.dto.js';
import { Application } from './entities/application.entity.js';
import { RecruiterContact } from './entities/recruiter-contact.entity.js';
import { ApplicationNotFoundException } from './exceptions/application-not-found.exception.js';
import { RecruiterContactLimitReachedException } from './exceptions/recruiter-contact-limit-reached.exception.js';
import { RecruiterContactNotFoundException } from './exceptions/recruiter-contact-not-found.exception.js';
import { RecruiterContactMapper } from './mappers/recruiter-contact.mapper.js';

/**
 * Recruiter contacts of the authenticated user's applications. Operations on one
 * application (create, update, remove) first make sure the application belongs to the
 * user, then scope the contact by that application. The list reads (`listForApplication`,
 * `listForUser`) are scoped by owner in the query itself, through the `application`
 * relation, so they never return another user's contacts. Contact writes do not touch
 * the board, so they never take the user's board lock, and they do not change the
 * application's `updated_at`. Events are logged with ids and changed field names only,
 * never with names, emails, phone numbers, links or notes.
 */
@Injectable()
export class RecruiterContactsService {
  private readonly logger = new Logger(RecruiterContactsService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Application)
    private readonly applications: Pick<Repository<Application>, 'existsBy'>,
    @InjectRepository(RecruiterContact)
    private readonly contacts: Pick<
      Repository<RecruiterContact>,
      'find' | 'findOneBy' | 'update' | 'delete'
    >,
    private readonly mapper: RecruiterContactMapper,
  ) {}

  /**
   * Adds a contact to an application of the user, in one transaction. The application
   * row is locked (`FOR NO KEY UPDATE`) before the contacts are counted, so concurrent
   * creates for one application run one after another and cannot exceed the limit.
   * `FOR NO KEY UPDATE` does not conflict with the `FOR KEY SHARE` lock of the foreign
   * key check on insert, nor with plain reads of the application.
   *
   * @param userId - The authenticated user.
   * @param applicationId - Id of the application the contact belongs to.
   * @param dto - Validated request body.
   * @returns The created contact.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   * @throws RecruiterContactLimitReachedException when the application already has the
   *   maximum number of contacts.
   */
  async create(
    userId: string,
    applicationId: string,
    dto: CreateRecruiterContactDto,
  ): Promise<RecruiterContactResponseDto> {
    const contact = await this.dataSource.transaction(async (manager) => {
      await this.lockOwnedApplication(manager, userId, applicationId);
      const count = await manager.countBy(RecruiterContact, { applicationId });
      if (count >= RECRUITER_CONTACT_LIMITS.maxPerApplication) {
        throw new RecruiterContactLimitReachedException();
      }
      const id = randomUUID();
      await manager.insert(RecruiterContact, {
        id,
        applicationId,
        ...this.mapper.toNewContact(dto),
      });
      return manager.findOneByOrFail(RecruiterContact, { id });
    });
    this.logger.log({
      msg: 'recruiter contact created',
      contactId: contact.id,
      applicationId,
      userId,
    });
    return this.mapper.toResponse(contact);
  }

  /**
   * Changes the fields present in the body; omitted fields stay as they are and `null`
   * clears a nullable field. The write is scoped by the contact id and the owned
   * application, so a contact of another application is never changed. An empty body
   * writes nothing and returns the contact.
   *
   * @param userId - The authenticated user.
   * @param applicationId - Id of the application the contact belongs to.
   * @param contactId - Contact id.
   * @param dto - Validated request body; an empty body changes nothing.
   * @returns The contact after the change.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   * @throws RecruiterContactNotFoundException when the application has no contact with
   *   this id.
   */
  async update(
    userId: string,
    applicationId: string,
    contactId: string,
    dto: UpdateRecruiterContactDto,
  ): Promise<RecruiterContactResponseDto> {
    await this.assertOwnedApplication(userId, applicationId);
    const changes = this.mapper.toChanges(dto);
    const fields = Object.keys(changes);
    if (fields.length > 0) {
      const result = await this.contacts.update(
        { id: contactId, applicationId },
        changes,
      );
      if (result.affected === 0) {
        throw new RecruiterContactNotFoundException();
      }
      this.logger.log({
        msg: 'recruiter contact updated',
        contactId,
        applicationId,
        userId,
        fields,
      });
    }
    // An empty change set is a plain read: TypeORM rejects an UPDATE without columns.
    return this.mapper.toResponse(
      await this.findContact(applicationId, contactId),
    );
  }

  /**
   * Deletes a contact of an application of the user.
   *
   * @param userId - The authenticated user.
   * @param applicationId - Id of the application the contact belongs to.
   * @param contactId - Contact id.
   * @throws ApplicationNotFoundException when the user has no application with this id.
   * @throws RecruiterContactNotFoundException when the application has no contact with
   *   this id.
   */
  async remove(
    userId: string,
    applicationId: string,
    contactId: string,
  ): Promise<void> {
    await this.assertOwnedApplication(userId, applicationId);
    const result = await this.contacts.delete({
      id: contactId,
      applicationId,
    });
    if (result.affected === 0) {
      throw new RecruiterContactNotFoundException();
    }
    this.logger.log({
      msg: 'recruiter contact deleted',
      contactId,
      applicationId,
      userId,
    });
  }

  /**
   * Returns the contacts of one application of the user, oldest first (`created_at`,
   * then `id` so contacts created at the same moment keep a stable order). The query
   * is scoped by the owner through the read-only `application` relation, so it never
   * returns another user's contacts, whatever the caller checked before. It does not
   * tell a missing application from an empty one: a caller that must answer `404` for
   * a foreign application (as `ApplicationsService.findOne` does) checks ownership
   * first. The list is bounded by the per-application limit, so it is not paginated.
   *
   * @param userId - The authenticated user.
   * @param applicationId - Application id.
   * @returns The contacts as response DTOs; empty when there are none or the
   *   application is not the user's.
   */
  async listForApplication(
    userId: string,
    applicationId: string,
  ): Promise<RecruiterContactResponseDto[]> {
    const contacts = await this.contacts.find({
      where: { applicationId, application: { userId } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return contacts.map((contact) => this.mapper.toResponse(contact));
  }

  /**
   * Returns every recruiter contact of the user across all of its applications, in one
   * query. The query is scoped by the owner through the `application` relation, which is
   * loaded with an explicit `select`: the contact fields plus the application id, company,
   * role and status. The application notes, the vacancy link and the owner id are never
   * read. A person linked to two applications appears twice, once per application. Oldest
   * first (`created_at`, then `id`). The list is not paginated, and rejected applications
   * are included.
   *
   * @param userId - The authenticated user.
   * @returns The contacts with their application, in query order; empty when there are none.
   */
  async listForUser(userId: string): Promise<ContactListResponseDto> {
    const contacts = await this.contacts.find({
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        profileUrl: true,
        note: true,
        createdAt: true,
        updatedAt: true,
        application: { id: true, company: true, role: true, status: true },
      },
      where: { application: { userId } },
      relations: { application: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return this.mapper.toListResponse(contacts);
  }

  /** Throws when the user has no application with this id. */
  private async assertOwnedApplication(
    userId: string,
    applicationId: string,
  ): Promise<void> {
    const owned = await this.applications.existsBy({
      id: applicationId,
      userId,
    });
    if (!owned) {
      throw new ApplicationNotFoundException();
    }
  }

  /**
   * Locks the application row of the user inside the transaction, or throws when it is
   * missing or not owned. Only the id is read: the lock is what matters.
   */
  private async lockOwnedApplication(
    manager: EntityManager,
    userId: string,
    applicationId: string,
  ): Promise<void> {
    const application = await manager.findOne(Application, {
      select: { id: true },
      where: { id: applicationId, userId },
      lock: { mode: 'for_no_key_update' },
    });
    if (application === null) {
      throw new ApplicationNotFoundException();
    }
  }

  /** Loads a contact of the application, or throws when it is missing. */
  private async findContact(
    applicationId: string,
    contactId: string,
  ): Promise<RecruiterContact> {
    const contact = await this.contacts.findOneBy({
      id: contactId,
      applicationId,
    });
    if (contact === null) {
      throw new RecruiterContactNotFoundException();
    }
    return contact;
  }
}
