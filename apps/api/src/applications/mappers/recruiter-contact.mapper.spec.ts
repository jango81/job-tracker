import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  buildApplication,
  OTHER_USER_ID,
} from '../../../test/builders/application.builder.js';
import {
  buildRecruiterContact,
  RECRUITER_CONTACT_CREATED_AT,
  RECRUITER_CONTACT_EMAIL,
  RECRUITER_CONTACT_ID,
  RECRUITER_CONTACT_NAME,
  RECRUITER_CONTACT_NOTE,
  RECRUITER_CONTACT_PHONE,
  RECRUITER_CONTACT_PROFILE_URL,
} from '../../../test/builders/recruiter-contact.builder.js';
import { ContactApplicationDto } from '../dto/contact-application.dto.js';
import { ContactListItemDto } from '../dto/contact-list-item.dto.js';
import { ContactListResponseDto } from '../dto/contact-list-response.dto.js';
import { CreateRecruiterContactDto } from '../dto/create-recruiter-contact.dto.js';
import { RecruiterContactResponseDto } from '../dto/recruiter-contact-response.dto.js';
import { UpdateRecruiterContactDto } from '../dto/update-recruiter-contact.dto.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { RecruiterContactMapper } from './recruiter-contact.mapper.js';

/** Last change of the contact in the full mapping test. */
const UPDATED_AT = new Date('2026-02-04T12:30:00.000Z');

/** Notes of the application in the list item tests; they must never leave the mapper. */
const APPLICATION_NOTES = 'Referred by a former colleague.';

/** Id of a second contact, to check the order of a list. */
const SECOND_CONTACT_ID = '44444444-4444-4444-8444-444444444444';

/** Id of a second application, for a contact linked elsewhere. */
const SECOND_APPLICATION_ID = '55555555-5555-4555-8555-555555555555';

/** Builds a create body without validation, as the mapper receives it. */
const buildCreateDto = (
  overrides: Partial<CreateRecruiterContactDto> = {},
): CreateRecruiterContactDto =>
  Object.assign(new CreateRecruiterContactDto(), {
    name: RECRUITER_CONTACT_NAME,
    ...overrides,
  });

describe('RecruiterContactMapper.toResponse', () => {
  const mapper = new RecruiterContactMapper();

  it('returns a RecruiterContactResponseDto with every public field', () => {
    const contact = buildRecruiterContact({ updatedAt: UPDATED_AT });

    const dto = mapper.toResponse(contact);

    expect(dto).toStrictEqual(
      Object.assign(new RecruiterContactResponseDto(), {
        id: RECRUITER_CONTACT_ID,
        name: RECRUITER_CONTACT_NAME,
        email: RECRUITER_CONTACT_EMAIL,
        phone: RECRUITER_CONTACT_PHONE,
        profileUrl: RECRUITER_CONTACT_PROFILE_URL,
        note: RECRUITER_CONTACT_NOTE,
        createdAt: RECRUITER_CONTACT_CREATED_AT,
        updatedAt: UPDATED_AT,
      }),
    );
  });

  it('keeps unset optional fields as null', () => {
    const contact = buildRecruiterContact({
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });

    const dto = mapper.toResponse(contact);

    expect(dto).toMatchObject({
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });
  });

  it('never includes the application id', () => {
    const dto = mapper.toResponse(buildRecruiterContact());

    expect(JSON.stringify(dto)).not.toContain(APPLICATION_ID);
  });
});

describe('RecruiterContactMapper.toNewContact', () => {
  const mapper = new RecruiterContactMapper();

  it('returns every body field', () => {
    const dto = buildCreateDto({
      email: RECRUITER_CONTACT_EMAIL,
      phone: RECRUITER_CONTACT_PHONE,
      profileUrl: RECRUITER_CONTACT_PROFILE_URL,
      note: RECRUITER_CONTACT_NOTE,
    });

    const values = mapper.toNewContact(dto);

    expect(values).toStrictEqual({
      name: RECRUITER_CONTACT_NAME,
      email: RECRUITER_CONTACT_EMAIL,
      phone: RECRUITER_CONTACT_PHONE,
      profileUrl: RECRUITER_CONTACT_PROFILE_URL,
      note: RECRUITER_CONTACT_NOTE,
    });
  });

  it('sets omitted optional fields to null', () => {
    const values = mapper.toNewContact(buildCreateDto());

    expect(values).toStrictEqual({
      name: RECRUITER_CONTACT_NAME,
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });
  });
});

describe('RecruiterContactMapper.toChanges', () => {
  const mapper = new RecruiterContactMapper();

  it.each([
    ['name', 'John Hiring'],
    ['email', 'john.hiring@example.com'],
    ['phone', '+380 67 765 43 21'],
    ['profileUrl', 'https://github.com/john-hiring'],
    ['note', 'Met at a meetup.'],
  ] as const)('copies %s as is', (field, value) => {
    const dto = Object.assign(new UpdateRecruiterContactDto(), {
      [field]: value,
    });

    expect(mapper.toChanges(dto)).toStrictEqual({ [field]: value });
  });

  it.each(['email', 'phone', 'profileUrl', 'note'] as const)(
    'keeps a null %s to clear the field',
    (field) => {
      const dto = Object.assign(new UpdateRecruiterContactDto(), {
        [field]: null,
      });

      expect(mapper.toChanges(dto)).toStrictEqual({ [field]: null });
    },
  );

  it('returns an empty object for an empty body', () => {
    const changes = mapper.toChanges(new UpdateRecruiterContactDto());

    expect(changes).toStrictEqual({});
  });

  it('never copies properties outside the editable set', () => {
    const dto = Object.assign(new UpdateRecruiterContactDto(), {
      name: 'John Hiring',
      id: RECRUITER_CONTACT_ID,
      applicationId: APPLICATION_ID,
    });

    expect(mapper.toChanges(dto)).toStrictEqual({ name: 'John Hiring' });
  });
});

describe('RecruiterContactMapper.toListItem', () => {
  const mapper = new RecruiterContactMapper();

  it('returns the public contact fields with the application summary', () => {
    const contact = buildRecruiterContact({
      updatedAt: UPDATED_AT,
      application: buildApplication({ status: ApplicationStatus.INTERVIEW }),
    });

    const item = mapper.toListItem(contact);

    expect(item).toStrictEqual(
      Object.assign(new ContactListItemDto(), {
        id: RECRUITER_CONTACT_ID,
        name: RECRUITER_CONTACT_NAME,
        email: RECRUITER_CONTACT_EMAIL,
        phone: RECRUITER_CONTACT_PHONE,
        profileUrl: RECRUITER_CONTACT_PROFILE_URL,
        note: RECRUITER_CONTACT_NOTE,
        createdAt: RECRUITER_CONTACT_CREATED_AT,
        updatedAt: UPDATED_AT,
        application: Object.assign(new ContactApplicationDto(), {
          id: APPLICATION_ID,
          company: APPLICATION_COMPANY,
          role: APPLICATION_ROLE,
          status: ApplicationStatus.INTERVIEW,
        }),
      }),
    );
  });

  it('copies only the public application fields', () => {
    const contact = buildRecruiterContact({
      application: buildApplication({
        userId: OTHER_USER_ID,
        notes: APPLICATION_NOTES,
      }),
    });

    const item = mapper.toListItem(contact);

    expect(Object.keys(item.application).toSorted()).toStrictEqual([
      'company',
      'id',
      'role',
      'status',
    ]);
    expect(JSON.stringify(item)).not.toContain(APPLICATION_NOTES);
    expect(JSON.stringify(item)).not.toContain(OTHER_USER_ID);
  });

  it('keeps the contact fields free of the application id', () => {
    const item = mapper.toListItem(
      buildRecruiterContact({ application: buildApplication() }),
    );

    expect(item).not.toHaveProperty('applicationId');
  });

  it('throws when the application relation was not loaded', () => {
    const contact = buildRecruiterContact({ application: undefined });

    expect(() => mapper.toListItem(contact)).toThrow(
      `RecruiterContact ${RECRUITER_CONTACT_ID} was mapped to a list item without its application loaded`,
    );
  });
});

describe('RecruiterContactMapper.toListResponse', () => {
  const mapper = new RecruiterContactMapper();

  it('returns the items in the order of the given contacts', () => {
    const contacts = [
      buildRecruiterContact({
        id: RECRUITER_CONTACT_ID,
        application: buildApplication(),
      }),
      buildRecruiterContact({
        id: SECOND_CONTACT_ID,
        name: 'John Hiring',
        applicationId: SECOND_APPLICATION_ID,
        application: buildApplication({ id: SECOND_APPLICATION_ID }),
      }),
    ];

    const response = mapper.toListResponse(contacts);

    expect(response).toBeInstanceOf(ContactListResponseDto);
    expect(response.items.map((item) => item.id)).toStrictEqual([
      RECRUITER_CONTACT_ID,
      SECOND_CONTACT_ID,
    ]);
  });

  it('returns an empty items array for no contacts', () => {
    expect(mapper.toListResponse([])).toStrictEqual(
      Object.assign(new ContactListResponseDto(), { items: [] }),
    );
  });

  it('throws when any contact has no loaded application', () => {
    const contacts = [buildRecruiterContact({ application: undefined })];

    expect(() => mapper.toListResponse(contacts)).toThrow(
      /without its application loaded/,
    );
  });
});
