import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { BoardLockService } from '@/board/board-lock.service.js';
import { BoardPositionService } from '@/board/board-position.service.js';
import { CompanyNameMatcher } from '@/common/utils/company-name-matcher.js';
import { TextNormalizer } from '@/common/utils/text-normalizer.js';
import { LogoAttacher } from '@/company-logos/logo-attacher.js';
import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';
import { ResourceNotFoundException } from '@/exceptions/generic/resource-not-found.exception.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  buildApplication,
  OTHER_USER_ID,
} from '../../test/builders/application.builder.js';
import {
  buildLogoUrlBuilder,
  LOGO_KEY,
} from '../../test/builders/logo.builder.js';
import {
  buildStatusHistoryEntry,
  STATUS_HISTORY_CHANGED_AT,
} from '../../test/builders/status-history.builder.js';
import { USER_ID } from '../../test/builders/user.builder.js';
import type { RecruiterContactResponseDto } from './dto/recruiter-contact-response.dto.js';
import { ApplicationsService } from './applications.service.js';
import { Application } from './entities/application.entity.js';
import { StatusHistoryEntry } from './entities/status-history-entry.entity.js';
import { ApplicationStatus } from './enums/application-status.enum.js';
import { ApplicationNotFoundException } from './exceptions/application-not-found.exception.js';
import { ApplicationMapper } from './mappers/application.mapper.js';
import { StatusHistoryMapper } from './mappers/status-history.mapper.js';
import { RecruiterContactsService } from './recruiter-contacts.service.js';

/** Position that the fake `BoardPositionService` hands out. */
const NEXT_POSITION = 4;

/** What `BoardLockService.lock` throws when the user row is gone. */
const accountGone = () =>
  new ResourceNotFoundException('The account no longer exists.');

/** The smallest valid create body. */
const MINIMAL_DTO = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/** Id of the logo draft sent with a create body. */
const DRAFT_ID = '9d2c1a7e-3b4f-4c5d-8e6f-7a8b9c0d1e2f';

/** Ids of the history entries in the `getHistory` tests. */
const FIRST_ENTRY_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_ENTRY_ID = '22222222-2222-4222-8222-222222222222';

/** Ids of the contacts in the `findOne` tests, in creation order. */
const FIRST_CONTACT_ID = '33333333-3333-4333-8333-333333333333';
const SECOND_CONTACT_ID = '44444444-4444-4444-8444-444444444444';

/** A contact as `RecruiterContactsService.listForApplication` returns it. */
const contactResponse = (
  id: string,
  name: string,
): RecruiterContactResponseDto => ({
  id,
  name,
  email: null,
  phone: null,
  profileUrl: null,
  note: null,
  createdAt: STATUS_HISTORY_CHANGED_AT,
  updatedAt: STATUS_HISTORY_CHANGED_AT,
});

/** An `UPDATE` result that matched one row (the owned application). */
const ONE_ROW_AFFECTED = { affected: 1, raw: [], generatedMaps: [] };

/** An `UPDATE` result that matched no row (missing or not owned). */
const NO_ROW_AFFECTED = { affected: 0, raw: [], generatedMaps: [] };

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let findOneBy: ReturnType<typeof vi.fn<Repository<Application>['findOneBy']>>;
  let update: ReturnType<typeof vi.fn<Repository<Application>['update']>>;
  let findHistory: ReturnType<
    typeof vi.fn<Repository<StatusHistoryEntry>['find']>
  >;
  let manager: {
    insert: ReturnType<typeof vi.fn<EntityManager['insert']>>;
    findOneByOrFail: ReturnType<typeof vi.fn>;
    findOneBy: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn<EntityManager['delete']>>;
  };
  let lock: ReturnType<typeof vi.fn<BoardLockService['lock']>>;
  let nextPosition: ReturnType<
    typeof vi.fn<BoardPositionService['nextPosition']>
  >;
  let closeGap: ReturnType<typeof vi.fn<BoardPositionService['closeGap']>>;
  let moveCard: ReturnType<typeof vi.fn<BoardPositionService['moveCard']>>;
  let listContacts: ReturnType<
    typeof vi.fn<RecruiterContactsService['listForApplication']>
  >;
  let attach: ReturnType<typeof vi.fn<LogoAttacher['attach']>>;

  beforeEach(async () => {
    attach = vi.fn<LogoAttacher['attach']>().mockResolvedValue(null);
    findOneBy = vi
      .fn<Repository<Application>['findOneBy']>()
      .mockResolvedValue(buildApplication());
    update = vi
      .fn<Repository<Application>['update']>()
      .mockResolvedValue(ONE_ROW_AFFECTED);
    findHistory = vi
      .fn<Repository<StatusHistoryEntry>['find']>()
      .mockResolvedValue([]);
    manager = {
      insert: vi.fn<EntityManager['insert']>(),
      findOneByOrFail: vi.fn().mockResolvedValue(buildApplication()),
      findOneBy: vi.fn().mockResolvedValue(buildApplication()),
      delete: vi.fn<EntityManager['delete']>(),
    };
    closeGap = vi.fn<BoardPositionService['closeGap']>();
    moveCard = vi.fn<BoardPositionService['moveCard']>().mockResolvedValue({
      status: ApplicationStatus.APPLIED,
      position: 0,
    });
    lock = vi.fn<BoardLockService['lock']>().mockResolvedValue(undefined);
    listContacts = vi
      .fn<RecruiterContactsService['listForApplication']>()
      .mockResolvedValue([]);
    nextPosition = vi
      .fn<BoardPositionService['nextPosition']>()
      .mockResolvedValue(NEXT_POSITION);
    const transaction = vi.fn(
      async (work: (transactionManager: typeof manager) => Promise<unknown>) =>
        work(manager),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        ApplicationMapper,
        StatusHistoryMapper,
        { provide: LogoUrlBuilder, useValue: buildLogoUrlBuilder() },
        { provide: LogoAttacher, useValue: { attach } },
        CompanyNameMatcher,
        TextNormalizer,
        { provide: DataSource, useValue: { transaction } },
        { provide: BoardLockService, useValue: { lock } },
        {
          provide: RecruiterContactsService,
          useValue: { listForApplication: listContacts },
        },
        {
          provide: BoardPositionService,
          useValue: { nextPosition, closeGap, moveCard },
        },
        {
          provide: getRepositoryToken(Application),
          useValue: { findOneBy, update },
        },
        {
          provide: getRepositoryToken(StatusHistoryEntry),
          useValue: { find: findHistory },
        },
      ],
    }).compile();
    service = moduleRef.get(ApplicationsService);
  });

  /** The history entries written through the manager. */
  const historyInserts = () =>
    manager.insert.mock.calls.filter(
      ([entity]) => entity === StatusHistoryEntry,
    );

  describe('create', () => {
    it('creates the application in the wishlist column when no status is given', async () => {
      await service.create(USER_ID, MINIMAL_DTO);

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({ status: ApplicationStatus.WISHLIST }),
      );
    });

    it('places the application at the position from BoardPositionService', async () => {
      await service.create(USER_ID, {
        ...MINIMAL_DTO,
        status: ApplicationStatus.OFFER,
      });

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({
          userId: USER_ID,
          status: ApplicationStatus.OFFER,
          position: NEXT_POSITION,
        }),
      );
    });

    it('stores unset optional fields as null', async () => {
      await service.create(USER_ID, MINIMAL_DTO);

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({
          vacancyUrl: null,
          nextStepAt: null,
          nextStepLabel: null,
          notes: null,
        }),
      );
    });

    it('converts nextStepAt to the same moment as a Date', async () => {
      await service.create(USER_ID, {
        ...MINIMAL_DTO,
        nextStepAt: '2026-11-20T14:00:00+01:00',
      });

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({
          nextStepAt: new Date('2026-11-20T13:00:00.000Z'),
        }),
      );
    });

    it('writes a status history entry from null to the initial status', async () => {
      await service.create(USER_ID, {
        ...MINIMAL_DTO,
        status: ApplicationStatus.APPLIED,
      });

      expect(manager.insert).toHaveBeenCalledWith(
        StatusHistoryEntry,
        expect.objectContaining({
          fromStatus: null,
          toStatus: ApplicationStatus.APPLIED,
        }),
      );
    });

    it('links the history entry to the inserted application', async () => {
      await service.create(USER_ID, MINIMAL_DTO);

      const [[, application], [, entry]] = manager.insert.mock.calls;
      const applicationId: unknown = Reflect.get(application, 'id');
      expect(entry).toMatchObject({ applicationId });
    });

    it('returns the reloaded application as a response DTO without the owner id', async () => {
      const created = await service.create(USER_ID, MINIMAL_DTO);

      expect(created).toMatchObject({
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
      });
      expect(created).not.toHaveProperty('userId');
    });

    it('throws ResourceNotFoundException and inserts nothing when the user no longer exists', async () => {
      lock.mockRejectedValue(accountGone());

      const create = service.create(USER_ID, MINIMAL_DTO);

      await expect(create).rejects.toThrow(ResourceNotFoundException);
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('attaches the logo of the draft before the board lock is taken', async () => {
      attach.mockResolvedValue(LOGO_KEY);

      await service.create(USER_ID, { ...MINIMAL_DTO, logoDraftId: DRAFT_ID });

      expect(attach).toHaveBeenCalledWith(USER_ID, DRAFT_ID);
      expect(attach.mock.invocationCallOrder[0]).toBeLessThan(
        lock.mock.invocationCallOrder[0],
      );
    });

    it('stores the attached logo key with the new row', async () => {
      attach.mockResolvedValue(LOGO_KEY);

      await service.create(USER_ID, { ...MINIMAL_DTO, logoDraftId: DRAFT_ID });

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({ logoKey: LOGO_KEY }),
      );
    });

    it('does not try to attach a logo when the body has no logoDraftId', async () => {
      await service.create(USER_ID, MINIMAL_DTO);

      expect(attach).not.toHaveBeenCalled();
      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({ logoKey: null }),
      );
    });

    it('creates the application without a logo when the logo cannot be attached', async () => {
      attach.mockResolvedValue(null);

      const created = await service.create(USER_ID, {
        ...MINIMAL_DTO,
        logoDraftId: DRAFT_ID,
      });

      expect(manager.insert).toHaveBeenCalledWith(
        Application,
        expect.objectContaining({ logoKey: null }),
      );
      expect(created).toMatchObject({ company: APPLICATION_COMPANY });
    });
  });

  describe('findOne', () => {
    it('returns the application of the user', async () => {
      const found = await service.findOne(USER_ID, APPLICATION_ID);

      expect(found).toMatchObject({ id: APPLICATION_ID });
      expect(findOneBy).toHaveBeenCalledWith({
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('throws ApplicationNotFoundException when no application of the user has the id', async () => {
      findOneBy.mockResolvedValue(null);

      const find = service.findOne(OTHER_USER_ID, APPLICATION_ID);

      await expect(find).rejects.toThrow(ApplicationNotFoundException);
    });

    it('returns the contacts of the application in the order of the contacts service', async () => {
      listContacts.mockResolvedValue([
        contactResponse(FIRST_CONTACT_ID, 'Jane Recruiter'),
        contactResponse(SECOND_CONTACT_ID, 'John Hiring'),
      ]);

      const found = await service.findOne(USER_ID, APPLICATION_ID);

      expect(found.contacts).toEqual([
        contactResponse(FIRST_CONTACT_ID, 'Jane Recruiter'),
        contactResponse(SECOND_CONTACT_ID, 'John Hiring'),
      ]);
    });

    it('returns an empty contact list when the application has no contacts', async () => {
      const found = await service.findOne(USER_ID, APPLICATION_ID);

      expect(found.contacts).toEqual([]);
    });

    it('reads the contacts of the application for its owner, only after the ownership check', async () => {
      await service.findOne(USER_ID, APPLICATION_ID);

      expect(listContacts).toHaveBeenCalledWith(USER_ID, APPLICATION_ID);
      expect(findOneBy.mock.invocationCallOrder[0]).toBeLessThan(
        listContacts.mock.invocationCallOrder[0],
      );
    });

    it('never reads contacts when no application of the user has the id', async () => {
      findOneBy.mockResolvedValue(null);

      const find = service.findOne(OTHER_USER_ID, APPLICATION_ID);

      await expect(find).rejects.toThrow(ApplicationNotFoundException);
      expect(listContacts).not.toHaveBeenCalled();
    });
  });

  describe('getHistory', () => {
    it('returns the entries of the application mapped to the public fields', async () => {
      findHistory.mockResolvedValue([
        buildStatusHistoryEntry({
          id: FIRST_ENTRY_ID,
          fromStatus: null,
          toStatus: ApplicationStatus.WISHLIST,
        }),
        buildStatusHistoryEntry({
          id: SECOND_ENTRY_ID,
          fromStatus: ApplicationStatus.WISHLIST,
          toStatus: ApplicationStatus.APPLIED,
        }),
      ]);

      const history = await service.getHistory(USER_ID, APPLICATION_ID);

      expect(history).toEqual({
        items: [
          {
            id: FIRST_ENTRY_ID,
            fromStatus: null,
            toStatus: ApplicationStatus.WISHLIST,
            changedAt: STATUS_HISTORY_CHANGED_AT,
          },
          {
            id: SECOND_ENTRY_ID,
            fromStatus: ApplicationStatus.WISHLIST,
            toStatus: ApplicationStatus.APPLIED,
            changedAt: STATUS_HISTORY_CHANGED_AT,
          },
        ],
      });
    });

    it('asks for the entries of the application scoped to its owner, oldest first', async () => {
      await service.getHistory(USER_ID, APPLICATION_ID);

      expect(findHistory).toHaveBeenCalledWith({
        where: {
          applicationId: APPLICATION_ID,
          application: { userId: USER_ID },
        },
        order: { changedAt: 'ASC' },
      });
    });

    it('checks that the application belongs to the user before reading its history', async () => {
      await service.getHistory(USER_ID, APPLICATION_ID);

      expect(findOneBy).toHaveBeenCalledWith({
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('throws ApplicationNotFoundException and reads no history when no application of the user has the id', async () => {
      findOneBy.mockResolvedValue(null);

      const history = service.getHistory(OTHER_USER_ID, APPLICATION_ID);

      await expect(history).rejects.toThrow(ApplicationNotFoundException);
      expect(findHistory).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('writes only the fields present in the body, scoped by owner', async () => {
      await service.update(USER_ID, APPLICATION_ID, { company: 'Globex' });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { company: 'Globex' },
      );
    });

    it('does not read the stored application before the update when the body has no company', async () => {
      await service.update(USER_ID, APPLICATION_ID, { notes: 'Called back.' });

      expect(findOneBy).toHaveBeenCalledTimes(1);
    });

    it('reads the stored application before the update when the body has a company', async () => {
      await service.update(USER_ID, APPLICATION_ID, { company: 'Globex' });

      expect(findOneBy).toHaveBeenCalledTimes(2);
      expect(findOneBy).toHaveBeenCalledWith({
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('keeps the logo when the new company is the stored one without its legal form', async () => {
      findOneBy.mockResolvedValue(
        buildApplication({ company: 'Acme Oy', logoKey: LOGO_KEY }),
      );

      await service.update(USER_ID, APPLICATION_ID, { company: 'Acme' });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { company: 'Acme' },
      );
    });

    it('clears the stored logo key when the new company is another company', async () => {
      findOneBy.mockResolvedValue(buildApplication({ logoKey: LOGO_KEY }));

      await service.update(USER_ID, APPLICATION_ID, { company: 'Globex' });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { company: 'Globex', logoKey: null },
      );
    });

    it('does not write a logo key on a company change when the application has no logo', async () => {
      await service.update(USER_ID, APPLICATION_ID, { company: 'Globex' });

      const [, changes] = update.mock.calls[0];
      expect(changes).not.toHaveProperty('logoKey');
    });

    it('removes the logo when logoUrl is null', async () => {
      await service.update(USER_ID, APPLICATION_ID, { logoUrl: null });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { logoKey: null },
      );
    });

    it('throws ApplicationNotFoundException and changes nothing when a company change targets an application of another user', async () => {
      findOneBy.mockResolvedValue(null);

      const change = service.update(OTHER_USER_ID, APPLICATION_ID, {
        company: 'Globex',
      });

      await expect(change).rejects.toThrow(ApplicationNotFoundException);
      expect(update).not.toHaveBeenCalled();
    });

    it('passes null through to clear nullable fields', async () => {
      await service.update(USER_ID, APPLICATION_ID, {
        vacancyUrl: null,
        nextStepAt: null,
        nextStepLabel: null,
        notes: null,
      });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        {
          vacancyUrl: null,
          nextStepAt: null,
          nextStepLabel: null,
          notes: null,
        },
      );
    });

    it('converts nextStepAt to the same moment as a Date', async () => {
      await service.update(USER_ID, APPLICATION_ID, {
        nextStepAt: '2026-11-20T14:00:00+01:00',
      });

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { nextStepAt: new Date('2026-11-20T13:00:00.000Z') },
      );
    });

    it('never writes status or position, even when they reach the service', async () => {
      // The global ValidationPipe strips them; this guards the service on its own.
      const body = Object.assign(
        { notes: 'Called back.' },
        {
          status: ApplicationStatus.OFFER,
          position: 0,
          userId: OTHER_USER_ID,
        },
      );

      await service.update(USER_ID, APPLICATION_ID, body);

      expect(update).toHaveBeenCalledWith(
        { id: APPLICATION_ID, userId: USER_ID },
        { notes: 'Called back.' },
      );
    });

    it('returns the reloaded application after the change', async () => {
      findOneBy.mockResolvedValue(buildApplication({ company: 'Globex' }));

      const updated = await service.update(USER_ID, APPLICATION_ID, {
        company: 'Globex',
      });

      expect(updated).toMatchObject({ id: APPLICATION_ID, company: 'Globex' });
    });

    it('returns the current application without an UPDATE when the body is empty', async () => {
      const current = await service.update(USER_ID, APPLICATION_ID, {});

      expect(current).toMatchObject({ id: APPLICATION_ID });
      expect(update).not.toHaveBeenCalled();
    });

    it('throws ApplicationNotFoundException when the update matches no row', async () => {
      update.mockResolvedValue(NO_ROW_AFFECTED);

      const change = service.update(OTHER_USER_ID, APPLICATION_ID, {
        company: 'Globex',
      });

      await expect(change).rejects.toThrow(ApplicationNotFoundException);
    });

    it('throws ApplicationNotFoundException for an empty body when the application is not owned', async () => {
      findOneBy.mockResolvedValue(null);

      const change = service.update(OTHER_USER_ID, APPLICATION_ID, {});

      await expect(change).rejects.toThrow(ApplicationNotFoundException);
    });
  });

  describe('move', () => {
    const storedCard = buildApplication({
      status: ApplicationStatus.APPLIED,
      position: 2,
    });

    beforeEach(() => {
      manager.findOneBy.mockResolvedValue(storedCard);
    });

    it('takes the board lock before loading the application', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      const [lockOrder] = lock.mock.invocationCallOrder;
      const [readOrder] = manager.findOneBy.mock.invocationCallOrder;
      expect(lockOrder).toBeLessThan(readOrder);
    });

    it('loads the application scoped by owner', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      expect(manager.findOneBy).toHaveBeenCalledWith(Application, {
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('asks BoardPositionService to place the stored card at the requested status and position', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 1,
      });

      expect(moveCard).toHaveBeenCalledWith(
        manager,
        USER_ID,
        storedCard,
        ApplicationStatus.INTERVIEW,
        1,
      );
    });

    it('writes one history entry from the old to the new status when the column changes', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      expect(historyInserts()).toEqual([
        [
          StatusHistoryEntry,
          expect.objectContaining({
            applicationId: APPLICATION_ID,
            fromStatus: ApplicationStatus.APPLIED,
            toStatus: ApplicationStatus.INTERVIEW,
          }),
        ],
      ]);
    });

    it('takes the history time from clock_timestamp() instead of the transaction start', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      const [[, entry]] = historyInserts();
      const changedAt: unknown = Reflect.get(entry, 'changedAt');
      // TypeORM runs a function value as a raw SQL expression.
      expect(changedAt).toBeInstanceOf(Function);
      expect(String(changedAt)).toContain('clock_timestamp()');
    });

    it('re-reads the moved application scoped by owner', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      expect(manager.findOneByOrFail).toHaveBeenCalledWith(Application, {
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('writes no history entry when the card stays in its column', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.APPLIED,
        position: 0,
      });

      expect(historyInserts()).toEqual([]);
    });

    it('writes no history entry for a move to the position the card already has', async () => {
      await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.APPLIED,
        position: 2,
      });

      expect(historyInserts()).toEqual([]);
    });

    it('returns the reloaded application with its new status and position', async () => {
      manager.findOneByOrFail.mockResolvedValue(
        buildApplication({
          status: ApplicationStatus.INTERVIEW,
          position: 1,
        }),
      );

      const moved = await service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 1,
      });

      expect(moved).toMatchObject({
        id: APPLICATION_ID,
        status: ApplicationStatus.INTERVIEW,
        position: 1,
      });
      expect(moved).not.toHaveProperty('userId');
    });

    it('throws ResourceNotFoundException and moves nothing when the account no longer exists', async () => {
      lock.mockRejectedValue(accountGone());

      const move = service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      await expect(move).rejects.toThrow(ResourceNotFoundException);
      expect(manager.findOneBy).not.toHaveBeenCalled();
      expect(moveCard).not.toHaveBeenCalled();
      expect(historyInserts()).toEqual([]);
    });

    it('throws ApplicationNotFoundException and writes nothing when the application is missing or not owned', async () => {
      manager.findOneBy.mockResolvedValue(null);

      const move = service.move(OTHER_USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      await expect(move).rejects.toThrow(ApplicationNotFoundException);
      expect(moveCard).not.toHaveBeenCalled();
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('propagates a failure of moveCard and writes no history entry', async () => {
      const failure = new Error('database unavailable');
      moveCard.mockRejectedValue(failure);

      const move = service.move(USER_ID, APPLICATION_ID, {
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });

      await expect(move).rejects.toBe(failure);
      expect(historyInserts()).toEqual([]);
    });
  });

  describe('remove', () => {
    it('deletes the application scoped by owner', async () => {
      await service.remove(USER_ID, APPLICATION_ID);

      expect(manager.delete).toHaveBeenCalledWith(Application, {
        id: APPLICATION_ID,
        userId: USER_ID,
      });
    });

    it('closes the gap at the position of the deleted card in its column', async () => {
      manager.findOneBy.mockResolvedValue(
        buildApplication({
          status: ApplicationStatus.SCREENING,
          position: 2,
        }),
      );

      await service.remove(USER_ID, APPLICATION_ID);

      expect(closeGap).toHaveBeenCalledWith(
        manager,
        USER_ID,
        ApplicationStatus.SCREENING,
        2,
      );
    });

    it('takes the board lock before reading the application', async () => {
      await service.remove(USER_ID, APPLICATION_ID);

      const [lockOrder] = lock.mock.invocationCallOrder;
      const [readOrder] = manager.findOneBy.mock.invocationCallOrder;
      expect(lockOrder).toBeLessThan(readOrder);
    });

    it('throws ApplicationNotFoundException and changes nothing when the application is not owned', async () => {
      manager.findOneBy.mockResolvedValue(null);

      const remove = service.remove(OTHER_USER_ID, APPLICATION_ID);

      await expect(remove).rejects.toThrow(ApplicationNotFoundException);
      expect(manager.delete).not.toHaveBeenCalled();
      expect(closeGap).not.toHaveBeenCalled();
    });

    it('throws ResourceNotFoundException when the account no longer exists', async () => {
      lock.mockRejectedValue(accountGone());

      const remove = service.remove(USER_ID, APPLICATION_ID);

      await expect(remove).rejects.toThrow(ResourceNotFoundException);
      expect(manager.delete).not.toHaveBeenCalled();
    });
  });
});
