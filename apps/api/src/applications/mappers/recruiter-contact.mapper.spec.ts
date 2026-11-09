import { APPLICATION_ID } from '../../../test/builders/application.builder.js';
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
import { CreateRecruiterContactDto } from '../dto/create-recruiter-contact.dto.js';
import { RecruiterContactResponseDto } from '../dto/recruiter-contact-response.dto.js';
import { UpdateRecruiterContactDto } from '../dto/update-recruiter-contact.dto.js';
import { RecruiterContactMapper } from './recruiter-contact.mapper.js';

/** Last change of the contact in the full mapping test. */
const UPDATED_AT = new Date('2026-02-04T12:30:00.000Z');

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
