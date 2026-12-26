import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import {
  APPLICATION_ID,
  buildApplication,
  OTHER_USER_ID,
} from '../../test/builders/application.builder.js';
import {
  buildRecruiterContact,
  RECRUITER_CONTACT_ID,
  RECRUITER_CONTACT_NAME,
} from '../../test/builders/recruiter-contact.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import { ContactListResponseDto } from './dto/contact-list-response.dto.js';
import { Application } from './entities/application.entity.js';
import { RecruiterContact } from './entities/recruiter-contact.entity.js';
import { ApplicationNotFoundException } from './exceptions/application-not-found.exception.js';
import { RecruiterContactLimitReachedException } from './exceptions/recruiter-contact-limit-reached.exception.js';
import { RecruiterContactNotFoundException } from './exceptions/recruiter-contact-not-found.exception.js';
import { RecruiterContactMapper } from './mappers/recruiter-contact.mapper.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/** Most contacts one application may have (`RECRUITER_CONTACT_LIMITS.maxPerApplication`). */
const CONTACT_LIMIT = 20;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Ids of the contacts in the `listForApplication` tests, in creation order. */
const FIRST_CONTACT_ID = '33333333-3333-4333-8333-333333333333';
const SECOND_CONTACT_ID = '44444444-4444-4444-8444-444444444444';

/** Id of a second application of the user, used by the `listForUser` tests. */
const SECOND_APPLICATION_ID = '55555555-5555-4555-8555-555555555555';

/** The smallest valid create body. */
const MINIMAL_DTO = { name: RECRUITER_CONTACT_NAME };

/** A write result that matched one row (the contact of the owned application). */
const ONE_ROW_AFFECTED = { affected: 1, raw: [], generatedMaps: [] };

/** An `UPDATE` result that matched no row (missing or under another application). */
const NO_ROW_UPDATED = { affected: 0, raw: [], generatedMaps: [] };

/** A `DELETE` result that matched no row (missing or under another application). */
const NO_ROW_DELETED = { affected: 0, raw: [] };

describe('RecruiterContactsService', () => {
  let service: RecruiterContactsService;
  let existsBy: ReturnType<typeof vi.fn<Repository<Application>['existsBy']>>;
  let findOneBy: ReturnType<
    typeof vi.fn<Repository<RecruiterContact>['findOneBy']>
  >;
  let find: ReturnType<typeof vi.fn<Repository<RecruiterContact>['find']>>;
  let update: ReturnType<typeof vi.fn<Repository<RecruiterContact>['update']>>;
  let deleteContact: ReturnType<
    typeof vi.fn<Repository<RecruiterContact>['delete']>
  >;
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    countBy: ReturnType<typeof vi.fn>;
    insert: ReturnType<typeof vi.fn>;
    findOneByOrFail: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    existsBy = vi
      .fn<Repository<Application>['existsBy']>()
      .mockResolvedValue(true);
    findOneBy = vi
      .fn<Repository<RecruiterContact>['findOneBy']>()
      .mockResolvedValue(buildRecruiterContact());
    find = vi.fn<Repository<RecruiterContact>['find']>().mockResolvedValue([]);
    update = vi
      .fn<Repository<RecruiterContact>['update']>()
      .mockResolvedValue(ONE_ROW_AFFECTED);
    deleteContact = vi
      .fn<Repository<RecruiterContact>['delete']>()
      .mockResolvedValue(ONE_ROW_AFFECTED);
    manager = {
      findOne: vi.fn().mockResolvedValue({ id: APPLICATION_ID }),
      countBy: vi.fn().mockResolvedValue(0),
      insert: vi.fn(),
      findOneByOrFail: vi.fn().mockResolvedValue(buildRecruiterContact()),
    };
    const transaction = vi.fn(
      async (work: (transactionManager: typeof manager) => Promise<unknown>) =>
        work(manager),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        RecruiterContactsService,
        RecruiterContactMapper,
        { provide: DataSource, useValue: { transaction } },
        { provide: getRepositoryToken(Application), useValue: { existsBy } },
        {
          provide: getRepositoryToken(RecruiterContact),
          useValue: { find, findOneBy, update, delete: deleteContact },
        },
      ],
    }).compile();
    service = moduleRef.get(RecruiterContactsService);
  });

  describe('create', () => {
    it('locks the application of the user before counting its contacts', async () => {
      await service.create(USER_ID, APPLICATION_ID, MINIMAL_DTO);

      expect(manager.findOne).toHaveBeenCalledWith(Application, {
        select: { id: true },
        where: { id: APPLICATION_ID, userId: USER_ID },
        lock: { mode: 'for_no_key_update' },
      });
    });

    it('inserts the contact under the application with unset fields as null', async () => {
      await service.create(USER_ID, APPLICATION_ID, MINIMAL_DTO);

      expect(manager.insert).toHaveBeenCalledWith(RecruiterContact, {
        id: expect.stringMatching(UUID_PATTERN),
        applicationId: APPLICATION_ID,
        name: RECRUITER_CONTACT_NAME,
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      });
    });

    it('returns the reloaded contact as a response DTO without the application id', async () => {
      const created = await service.create(
        USER_ID,
        APPLICATION_ID,
        MINIMAL_DTO,
      );

      expect(created).toMatchObject({
        id: RECRUITER_CONTACT_ID,
        name: RECRUITER_CONTACT_NAME,
      });
      expect(created).not.toHaveProperty('applicationId');
    });

    it('accepts the last contact below the limit', async () => {
      manager.countBy.mockResolvedValue(CONTACT_LIMIT - 1);

      await service.create(USER_ID, APPLICATION_ID, MINIMAL_DTO);

      expect(manager.insert).toHaveBeenCalledTimes(1);
    });

    it('throws RecruiterContactLimitReachedException and inserts nothing at the limit', async () => {
      manager.countBy.mockResolvedValue(CONTACT_LIMIT);

      const create = service.create(USER_ID, APPLICATION_ID, MINIMAL_DTO);

      await expect(create).rejects.toThrow(
        RecruiterContactLimitReachedException,
      );
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('states the limit in the exception detail', async () => {
      manager.countBy.mockResolvedValue(CONTACT_LIMIT);

      const create = service.create(USER_ID, APPLICATION_ID, MINIMAL_DTO);

      await expect(create).rejects.toMatchObject({
        detail: 'An application can have at most 20 contacts.',
      });
    });

    it('throws ApplicationNotFoundException and inserts nothing when the application belongs to another user', async () => {
      manager.findOne.mockResolvedValue(null);

      const create = service.create(OTHER_USER_ID, APPLICATION_ID, MINIMAL_DTO);

      await expect(create).rejects.toThrow(ApplicationNotFoundException);
      expect(manager.insert).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('writes only the fields present in the body, scoped by the application', async () => {
      await service.update(USER_ID, APPLICATION_ID, RECRUITER_CONTACT_ID, {
        phone: '+380 67 765 43 21',
      });

      expect(update).toHaveBeenCalledWith(
        { id: RECRUITER_CONTACT_ID, applicationId: APPLICATION_ID },
        { phone: '+380 67 765 43 21' },
      );
    });

    it('passes null through to clear a nullable field', async () => {
      await service.update(USER_ID, APPLICATION_ID, RECRUITER_CONTACT_ID, {
        email: null,
      });

      expect(update).toHaveBeenCalledWith(
        { id: RECRUITER_CONTACT_ID, applicationId: APPLICATION_ID },
        { email: null },
      );
    });

    it('returns the contact read after the change', async () => {
      findOneBy.mockResolvedValue(
        buildRecruiterContact({ phone: '+380 67 765 43 21' }),
      );

      const updated = await service.update(
        USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
        { phone: '+380 67 765 43 21' },
      );

      expect(updated).toMatchObject({
        id: RECRUITER_CONTACT_ID,
        phone: '+380 67 765 43 21',
      });
    });

    it('writes nothing and returns the contact for an empty body', async () => {
      const updated = await service.update(
        USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
        {},
      );

      expect(update).not.toHaveBeenCalled();
      expect(updated).toMatchObject({ id: RECRUITER_CONTACT_ID });
    });

    it('throws RecruiterContactNotFoundException for an empty body when the contact is missing', async () => {
      findOneBy.mockResolvedValue(null);

      const read = service.update(
        USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
        {},
      );

      await expect(read).rejects.toThrow(RecruiterContactNotFoundException);
    });

    it('throws RecruiterContactNotFoundException when no contact of the application has the id', async () => {
      update.mockResolvedValue(NO_ROW_UPDATED);

      const change = service.update(
        USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
        { name: 'John Hiring' },
      );

      await expect(change).rejects.toThrow(RecruiterContactNotFoundException);
    });

    it('throws ApplicationNotFoundException and writes nothing when the application belongs to another user', async () => {
      existsBy.mockResolvedValue(false);

      const change = service.update(
        OTHER_USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
        { name: 'John Hiring' },
      );

      await expect(change).rejects.toThrow(ApplicationNotFoundException);
      expect(update).not.toHaveBeenCalled();
    });

    it('checks the application by id and owner', async () => {
      await service.update(USER_ID, APPLICATION_ID, RECRUITER_CONTACT_ID, {});

      expect(existsBy).toHaveBeenCalledWith({
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });
  });

  describe('listForApplication', () => {
    it('asks for the contacts of the application scoped to its owner, oldest first with the id as tiebreaker', async () => {
      await service.listForApplication(USER_ID, APPLICATION_ID);

      expect(find).toHaveBeenCalledWith({
        where: {
          applicationId: APPLICATION_ID,
          application: { userId: USER_ID },
        },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    });

    it('returns the contacts as response DTOs in the order of the query', async () => {
      find.mockResolvedValue([
        buildRecruiterContact({ id: FIRST_CONTACT_ID, name: 'Jane Recruiter' }),
        buildRecruiterContact({ id: SECOND_CONTACT_ID, name: 'John Hiring' }),
      ]);

      const contacts = await service.listForApplication(
        USER_ID,
        APPLICATION_ID,
      );

      expect(contacts.map(({ id, name }) => ({ id, name }))).toEqual([
        { id: FIRST_CONTACT_ID, name: 'Jane Recruiter' },
        { id: SECOND_CONTACT_ID, name: 'John Hiring' },
      ]);
      expect(contacts[0]).not.toHaveProperty('applicationId');
    });
  });

  describe('listForUser', () => {
    it('runs one query for the contacts of the user with the application selected explicitly, oldest first', async () => {
      await service.listForUser(USER_ID);

      expect(find).toHaveBeenCalledTimes(1);
      expect(find).toHaveBeenCalledWith({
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
        where: { application: { userId: USER_ID } },
        relations: { application: true },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    });

    it('returns an empty list when the user has no contacts', async () => {
      const response = await service.listForUser(USER_ID);

      expect(response).toStrictEqual(
        Object.assign(new ContactListResponseDto(), { items: [] }),
      );
    });

    it('returns the items in the order of the query, each with its application', async () => {
      find.mockResolvedValue([
        buildRecruiterContact({
          id: FIRST_CONTACT_ID,
          name: 'Jane Recruiter',
          application: buildApplication(),
        }),
        buildRecruiterContact({
          id: SECOND_CONTACT_ID,
          name: 'John Hiring',
          applicationId: SECOND_APPLICATION_ID,
          application: buildApplication({ id: SECOND_APPLICATION_ID }),
        }),
      ]);

      const { items } = await service.listForUser(USER_ID);

      expect(
        items.map(({ id, name, application }) => ({
          id,
          name,
          applicationId: application.id,
        })),
      ).toStrictEqual([
        {
          id: FIRST_CONTACT_ID,
          name: 'Jane Recruiter',
          applicationId: APPLICATION_ID,
        },
        {
          id: SECOND_CONTACT_ID,
          name: 'John Hiring',
          applicationId: SECOND_APPLICATION_ID,
        },
      ]);
      expect(items[0]).not.toHaveProperty('applicationId');
    });

    it('keeps both rows of a person linked to two applications, each with its own application', async () => {
      find.mockResolvedValue([
        buildRecruiterContact({
          id: FIRST_CONTACT_ID,
          name: 'Jane Recruiter',
          email: 'jane.recruiter@example.com',
          applicationId: APPLICATION_ID,
          application: buildApplication(),
        }),
        buildRecruiterContact({
          id: SECOND_CONTACT_ID,
          name: 'Jane Recruiter',
          email: 'jane.recruiter@example.com',
          applicationId: SECOND_APPLICATION_ID,
          application: buildApplication({ id: SECOND_APPLICATION_ID }),
        }),
      ]);

      const { items } = await service.listForUser(USER_ID);

      expect(
        items.map(({ id, name, email, application }) => ({
          id,
          name,
          email,
          applicationId: application.id,
        })),
      ).toStrictEqual([
        {
          id: FIRST_CONTACT_ID,
          name: 'Jane Recruiter',
          email: 'jane.recruiter@example.com',
          applicationId: APPLICATION_ID,
        },
        {
          id: SECOND_CONTACT_ID,
          name: 'Jane Recruiter',
          email: 'jane.recruiter@example.com',
          applicationId: SECOND_APPLICATION_ID,
        },
      ]);
    });

    it('throws when a contact comes back without its application', async () => {
      find.mockResolvedValue([
        buildRecruiterContact({ application: undefined }),
      ]);

      const list = service.listForUser(USER_ID);

      await expect(list).rejects.toThrow(/without its application loaded/);
    });
  });

  describe('remove', () => {
    it('deletes the contact scoped by the application', async () => {
      await service.remove(USER_ID, APPLICATION_ID, RECRUITER_CONTACT_ID);

      expect(deleteContact).toHaveBeenCalledWith({
        id: RECRUITER_CONTACT_ID,
        applicationId: APPLICATION_ID,
      });
    });

    it('throws RecruiterContactNotFoundException when no contact of the application has the id', async () => {
      deleteContact.mockResolvedValue(NO_ROW_DELETED);

      const remove = service.remove(
        USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
      );

      await expect(remove).rejects.toThrow(RecruiterContactNotFoundException);
    });

    it('throws ApplicationNotFoundException and deletes nothing when the application belongs to another user', async () => {
      existsBy.mockResolvedValue(false);

      const remove = service.remove(
        OTHER_USER_ID,
        APPLICATION_ID,
        RECRUITER_CONTACT_ID,
      );

      await expect(remove).rejects.toThrow(ApplicationNotFoundException);
      expect(deleteContact).not.toHaveBeenCalled();
    });
  });
});
