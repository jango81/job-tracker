import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  RECRUITER_CONTACT_EMAIL,
  RECRUITER_CONTACT_NAME,
  RECRUITER_CONTACT_NOTE,
  RECRUITER_CONTACT_PHONE,
  RECRUITER_CONTACT_PROFILE_URL,
} from '../../../test/builders/recruiter-contact.builder.js';
import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { RECRUITER_CONTACT_LIMITS } from '../applications.constants.js';
import { CreateRecruiterContactDto } from './create-recruiter-contact.dto.js';

/** The smallest valid body: only the name. */
const MINIMAL_BODY = { name: RECRUITER_CONTACT_NAME };

/** A valid body with every field set. */
const FULL_BODY = {
  ...MINIMAL_BODY,
  email: RECRUITER_CONTACT_EMAIL,
  phone: RECRUITER_CONTACT_PHONE,
  profileUrl: RECRUITER_CONTACT_PROFILE_URL,
  note: RECRUITER_CONTACT_NOTE,
};

/** Local part and top-level domain of the generated email addresses. */
const EMAIL_LOCAL_PART = 'jane@';
const EMAIL_TOP_LEVEL_DOMAIN = '.com';

/**
 * A valid email address of the given total length. The domain is made of 60-character
 * labels separated by dots, because one label may have at most 63 characters.
 */
const emailOfLength = (length: number): string => {
  const domainLength =
    length - EMAIL_LOCAL_PART.length - EMAIL_TOP_LEVEL_DOMAIN.length;
  const domain = Array.from({ length: domainLength }, (_, index) =>
    index % 61 === 60 ? '.' : 'a',
  ).join('');
  return EMAIL_LOCAL_PART + domain + EMAIL_TOP_LEVEL_DOMAIN;
};

/** Prefix that makes an otherwise valid https link exactly `length` characters long. */
const PROFILE_URL_PREFIX = 'https://www.linkedin.com/in/';

/** A valid https link of the given total length. */
const profileUrlOfLength = (length: number): string =>
  PROFILE_URL_PREFIX + 'a'.repeat(length - PROFILE_URL_PREFIX.length);

describe('CreateRecruiterContactDto', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(CreateRecruiterContactDto, body);

  it('accepts a body with only a name', async () => {
    expect(await invalidProperties(MINIMAL_BODY)).toEqual([]);
  });

  it('accepts a body with every field set', async () => {
    expect(await invalidProperties(FULL_BODY)).toEqual([]);
  });

  it('accepts null for every nullable field', async () => {
    const body = {
      ...MINIMAL_BODY,
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('rejects a body without a name', async () => {
    expect(await invalidProperties({})).toEqual(['name']);
  });

  it('rejects a null name', async () => {
    expect(await invalidProperties({ name: null })).toEqual(['name']);
  });

  it('rejects a whitespace-only name', async () => {
    expect(await invalidProperties({ name: ' \t ' })).toEqual(['name']);
  });

  it('rejects a name with a line break', async () => {
    expect(await invalidProperties({ name: 'Jane\nRecruiter' })).toEqual([
      'name',
    ]);
  });

  it('trims name, email, phone and profileUrl but keeps the note as sent', () => {
    const body = {
      name: ' Jane Recruiter ',
      email: ` ${RECRUITER_CONTACT_EMAIL} `,
      phone: ` ${RECRUITER_CONTACT_PHONE} `,
      profileUrl: ` ${RECRUITER_CONTACT_PROFILE_URL} `,
      note: '  indented\n',
    };

    const dto = plainToInstance(CreateRecruiterContactDto, body);

    expect(dto).toStrictEqual(
      Object.assign(new CreateRecruiterContactDto(), {
        name: 'Jane Recruiter',
        email: RECRUITER_CONTACT_EMAIL,
        phone: RECRUITER_CONTACT_PHONE,
        profileUrl: RECRUITER_CONTACT_PROFILE_URL,
        note: '  indented\n',
      }),
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', '  \n '],
  ])('turns a %s note into null', async (_name, note) => {
    const body = { ...MINIMAL_BODY, note };

    const dto = plainToInstance(CreateRecruiterContactDto, body);

    expect(dto.note).toBeNull();
    expect(await invalidProperties(body)).toEqual([]);
  });

  it('accepts a note with line breaks and tabs', async () => {
    const body = { ...MINIMAL_BODY, note: 'First line\r\nSecond\tline' };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('rejects a note with a control character other than tab and line breaks', async () => {
    const body = { ...MINIMAL_BODY, note: 'Call\u0007back' };

    expect(await invalidProperties(body)).toEqual(['note']);
  });

  it.each([
    ['name', 'Jane\u202ERecruiter'],
    ['name', 'Jane\u2066Recruiter'],
    ['note', 'Call back\u200F tomorrow'],
    ['email', 'jane\u202E@example.com'],
    ['profileUrl', 'https://www.linkedin.com/in/jane\u202Erecruiter'],
  ])('rejects %s with a bidi formatting character', async (field, value) => {
    const body = { ...MINIMAL_BODY, [field]: value };

    expect(await invalidProperties(body)).toEqual([field]);
  });

  it('accepts a name with an emoji sequence joined by a zero-width joiner', async () => {
    const body = { name: 'Jane 👩\u200D💻 Recruiter' };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it.each([
    ['name', 'a'.repeat(RECRUITER_CONTACT_LIMITS.nameMaxLength)],
    ['email', emailOfLength(RECRUITER_CONTACT_LIMITS.emailMaxLength)],
    ['phone', '1'.repeat(RECRUITER_CONTACT_LIMITS.phoneMaxLength)],
    [
      'profileUrl',
      profileUrlOfLength(RECRUITER_CONTACT_LIMITS.profileUrlMaxLength),
    ],
    ['note', 'a'.repeat(RECRUITER_CONTACT_LIMITS.noteMaxLength)],
  ])('accepts %s at the maximum length', async (field, value) => {
    const body = { ...MINIMAL_BODY, [field]: value };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it.each([
    ['name', 'a'.repeat(RECRUITER_CONTACT_LIMITS.nameMaxLength + 1)],
    ['email', emailOfLength(RECRUITER_CONTACT_LIMITS.emailMaxLength + 1)],
    ['phone', '1'.repeat(RECRUITER_CONTACT_LIMITS.phoneMaxLength + 1)],
    [
      'profileUrl',
      profileUrlOfLength(RECRUITER_CONTACT_LIMITS.profileUrlMaxLength + 1),
    ],
    ['note', 'a'.repeat(RECRUITER_CONTACT_LIMITS.noteMaxLength + 1)],
  ])('rejects %s longer than the maximum length', async (field, value) => {
    const body = { ...MINIMAL_BODY, [field]: value };

    expect(await invalidProperties(body)).toEqual([field]);
  });

  it.each([
    'not an email',
    'jane@',
    '@example.com',
    'jane@example',
    '"<img src=x onerror=alert(1)>"@example.com',
    '"jane doe"@example.com',
    'jane<script>@example.com',
    'jane(comment)@example.com',
    'jane@[192.168.0.1]',
    'Jane Recruiter <jane@example.com>',
  ])('rejects the email %s', async (email) => {
    const body = { ...MINIMAL_BODY, email };

    expect(await invalidProperties(body)).toEqual(['email']);
  });

  it.each([
    'jane.recruiter+jobs@example.com',
    "o'brien@example.co.uk",
    'олена@example.com',
  ])('accepts the email %s', async (email) => {
    const body = { ...MINIMAL_BODY, email };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('explains the forbidden email characters in the error message', async () => {
    const dto = plainToInstance(CreateRecruiterContactDto, {
      ...MINIMAL_BODY,
      email: '"<img src=x onerror=alert(1)>"@example.com',
    });

    const [error] = await validate(dto);

    expect(error.constraints).toMatchObject({
      matches:
        'email must not contain whitespace, quotes, angle brackets, backslashes, commas, semicolons, colons, parentheses, square brackets or control characters',
    });
  });

  it('keeps the case of the email', () => {
    const dto = plainToInstance(CreateRecruiterContactDto, {
      ...MINIMAL_BODY,
      email: 'Jane.Recruiter@Example.com',
    });

    expect(dto.email).toBe('Jane.Recruiter@Example.com');
  });

  it.each(['+380 44 123-45-67', '(044) 123.45.67', '0441234567'])(
    'accepts the phone %s',
    async (phone) => {
      const body = { ...MINIMAL_BODY, phone };

      expect(await invalidProperties(body)).toEqual([]);
    },
  );

  it.each([
    '+380 44 CALL-ME',
    '044 123 45 67 ext. 5',
    '380+44',
    '   ',
    '+',
    '()',
    '- . -',
  ])('rejects the phone %j', async (phone) => {
    const body = { ...MINIMAL_BODY, phone };

    expect(await invalidProperties(body)).toEqual(['phone']);
  });

  it('explains the phone rules in the error message', async () => {
    const dto = plainToInstance(CreateRecruiterContactDto, {
      ...MINIMAL_BODY,
      phone: '+380 44 CALL-ME',
    });

    const [error] = await validate(dto);

    expect(error.constraints).toEqual({
      matches:
        'phone must contain at least one digit and only digits, spaces, parentheses, dots, hyphens and a leading +',
    });
  });

  it.each([
    'javascript:alert(1)',
    'https://user@evil.com',
    'https://user:pass@evil.com',
    'www.linkedin.com/in/jane-recruiter',
  ])('rejects the profile link %s', async (profileUrl) => {
    const body = { ...MINIMAL_BODY, profileUrl };

    expect(await invalidProperties(body)).toEqual(['profileUrl']);
  });

  it.each([
    'https://www.linkedin.com/in/jane-recruiter',
    'http://github.com/jane-recruiter',
    'https://jane.example.com/about',
  ])('accepts the profile link %s on any host', async (profileUrl) => {
    const body = { ...MINIMAL_BODY, profileUrl };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it.each([
    ['id', '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d'],
    ['applicationId', '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d'],
    ['userId', '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c'],
  ])('rejects the field %s', async (field, value) => {
    const body = { ...MINIMAL_BODY, [field]: value };

    expect(await invalidProperties(body)).toEqual([field]);
  });
});
