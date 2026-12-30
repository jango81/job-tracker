import { plainToInstance } from 'class-transformer';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
  LOGO_KEY,
} from '../../../test/builders/application.builder.js';
import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { APPLICATION_LIMITS } from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { CreateApplicationDto } from './create-application.dto.js';

/** The smallest valid body: only the required fields. */
const MINIMAL_BODY = {
  company: APPLICATION_COMPANY,
  role: APPLICATION_ROLE,
};

/** A valid body with every field set. */
const FULL_BODY = {
  ...MINIMAL_BODY,
  vacancyUrl: APPLICATION_VACANCY_URL,
  status: ApplicationStatus.INTERVIEW,
  nextStepAt: '2026-11-20T14:00:00+01:00',
  nextStepLabel: 'Technical interview',
  notes: 'Referred by a former colleague.',
};

/** Prefix that makes an otherwise valid https link exactly `length` characters long. */
const VACANCY_URL_PREFIX = 'https://jobs.example.com/';

/** A valid https link of the given total length. */
const urlOfLength = (length: number): string =>
  VACANCY_URL_PREFIX + 'a'.repeat(length - VACANCY_URL_PREFIX.length);

describe('CreateApplicationDto', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(CreateApplicationDto, body);

  it('accepts a body with only company and role', async () => {
    expect(await invalidProperties(MINIMAL_BODY)).toEqual([]);
  });

  it('accepts a body with every field set', async () => {
    expect(await invalidProperties(FULL_BODY)).toEqual([]);
  });

  it('accepts null for every nullable field', async () => {
    const body = {
      ...MINIMAL_BODY,
      vacancyUrl: null,
      nextStepAt: null,
      nextStepLabel: null,
      notes: null,
    };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('rejects a body without company and role', async () => {
    expect(await invalidProperties({})).toEqual(['company', 'role']);
  });

  it('rejects a whitespace-only company and role', async () => {
    const body = { company: '   ', role: '\t\n' };

    expect(await invalidProperties(body)).toEqual(['company', 'role']);
  });

  it('trims company, role, vacancyUrl and nextStepLabel but keeps notes as sent', async () => {
    const body = {
      company: '  Acme Corp ',
      role: ' Backend Developer ',
      vacancyUrl: ` ${APPLICATION_VACANCY_URL} `,
      nextStepLabel: ' Call ',
      notes: '  indented\n',
    };

    const dto = plainToInstance(CreateApplicationDto, body);

    expect(dto).toStrictEqual(
      Object.assign(new CreateApplicationDto(), {
        company: 'Acme Corp',
        role: 'Backend Developer',
        vacancyUrl: APPLICATION_VACANCY_URL,
        nextStepLabel: 'Call',
        notes: '  indented\n',
      }),
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', '  \n '],
  ])('turns %s notes into null', async (_name, notes) => {
    const body = { ...MINIMAL_BODY, notes };

    const dto = plainToInstance(CreateApplicationDto, body);

    expect(dto.notes).toBeNull();
    expect(await invalidProperties(body)).toEqual([]);
  });

  it('keeps non-empty notes exactly as sent, surrounding spaces included', () => {
    const dto = plainToInstance(CreateApplicationDto, {
      ...MINIMAL_BODY,
      notes: '  text  ',
    });

    expect(dto.notes).toBe('  text  ');
  });

  it.each([
    ['company', APPLICATION_LIMITS.companyMaxLength],
    ['role', APPLICATION_LIMITS.roleMaxLength],
    ['nextStepLabel', APPLICATION_LIMITS.nextStepLabelMaxLength],
    ['notes', APPLICATION_LIMITS.notesMaxLength],
  ])('rejects %s longer than %i characters', async (field, maxLength) => {
    const body = { ...MINIMAL_BODY, [field]: 'a'.repeat(maxLength + 1) };

    expect(await invalidProperties(body)).toEqual([field]);
  });

  it.each([
    ['company', APPLICATION_LIMITS.companyMaxLength],
    ['role', APPLICATION_LIMITS.roleMaxLength],
    ['nextStepLabel', APPLICATION_LIMITS.nextStepLabelMaxLength],
    ['notes', APPLICATION_LIMITS.notesMaxLength],
  ])('accepts %s of exactly %i characters', async (field, maxLength) => {
    const body = { ...MINIMAL_BODY, [field]: 'a'.repeat(maxLength) };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('rejects a whitespace-only nextStepLabel', async () => {
    const body = { ...MINIMAL_BODY, nextStepLabel: '   ' };

    expect(await invalidProperties(body)).toEqual(['nextStepLabel']);
  });

  it.each([
    ['company', 'NUL', 'Acme\u0000Corp'],
    ['company', 'BEL', 'Acme\u0007Corp'],
    ['company', 'tab', 'Acme\tCorp'],
    ['role', 'NUL', 'Backend\u0000Developer'],
    ['role', 'line feed', 'Backend\nDeveloper'],
    ['nextStepLabel', 'NUL', 'Technical\u0000interview'],
    ['nextStepLabel', 'carriage return', 'Technical\rinterview'],
    ['vacancyUrl', 'NUL', 'https://jobs.example.com/a\u0000b'],
    ['vacancyUrl', 'BEL', 'https://jobs.example.com/a\u0007b'],
    ['notes', 'NUL', 'Referred\u0000by a colleague.'],
    ['notes', 'BEL', 'Referred\u0007by a colleague.'],
    ['notes', 'DEL', 'Referred\u007fby a colleague.'],
    ['company', 'right-to-left override', 'Acme\u202ECorp'],
    ['role', 'left-to-right isolate', 'Backend\u2066Developer'],
    ['nextStepLabel', 'right-to-left mark', 'Call\u200F back'],
    [
      'vacancyUrl',
      'right-to-left override',
      'https://jobs.example.com/\u202Egnp.exe',
    ],
    ['notes', 'pop directional formatting', 'Referred\u202Cby a colleague.'],
  ])('rejects %s containing a %s character', async (field, _name, value) => {
    const body = { ...MINIMAL_BODY, [field]: value };

    expect(await invalidProperties(body)).toEqual([field]);
  });

  it.each([
    ['line feeds', 'First line\nSecond line'],
    ['CRLF line breaks', 'First line\r\nSecond line'],
    ['tabs', 'Salary:\t5000'],
  ])('accepts notes with %s', async (_name, notes) => {
    const body = { ...MINIMAL_BODY, notes };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('accepts non-ASCII text in company and notes', async () => {
    const body = {
      ...MINIMAL_BODY,
      company: 'Zürich Labs — Kyiv',
      notes: 'Call Олена next week.',
    };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.example.com/vacancy.pdf',
    'jobs.example.com/backend-developer',
    'not a url',
    'https://user:pass@example.com',
    'https://user@example.com',
    'https://linkedin.com@evil.com',
  ])('rejects the vacancy link %s', async (vacancyUrl) => {
    const body = { ...MINIMAL_BODY, vacancyUrl };

    expect(await invalidProperties(body)).toEqual(['vacancyUrl']);
  });

  it.each([
    'https://jobs.example.com:8443/vacancy?id=42&ref=board#apply',
    'https://jobs.example.com/apply?email=hr@example.com',
  ])('accepts the vacancy link %s', async (vacancyUrl) => {
    const body = { ...MINIMAL_BODY, vacancyUrl };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('accepts an http vacancy link', async () => {
    const body = { ...MINIMAL_BODY, vacancyUrl: 'http://jobs.example.com/1' };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('accepts a vacancy link of exactly 2048 characters', async () => {
    const body = {
      ...MINIMAL_BODY,
      vacancyUrl: urlOfLength(APPLICATION_LIMITS.vacancyUrlMaxLength),
    };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it('rejects a vacancy link longer than 2048 characters', async () => {
    const body = {
      ...MINIMAL_BODY,
      vacancyUrl: urlOfLength(APPLICATION_LIMITS.vacancyUrlMaxLength + 1),
    };

    expect(await invalidProperties(body)).toEqual(['vacancyUrl']);
  });

  it('rejects a status that is not an ApplicationStatus', async () => {
    const body = { ...MINIMAL_BODY, status: 'archived' };

    expect(await invalidProperties(body)).toEqual(['status']);
  });

  it('rejects a null status', async () => {
    const body = { ...MINIMAL_BODY, status: null };

    expect(await invalidProperties(body)).toEqual(['status']);
  });

  it.each([
    '2026-11-20T13:00:00Z',
    '2026-11-20T13:00:00.000Z',
    '2026-11-20T13:00:00.123456789Z',
    '2026-11-20T08:00:00-05:00',
    '2026-11-20T14:00:00+01:00',
    '2026-11-20T13:00Z',
  ])('accepts nextStepAt %s', async (nextStepAt) => {
    const body = { ...MINIMAL_BODY, nextStepAt };

    expect(await invalidProperties(body)).toEqual([]);
  });

  it.each([
    '2026-11-20T13:00:00',
    '2026-11-20',
    '2026-02-30T13:00:00Z',
    'tomorrow',
    '1763643600000',
    '2026-11-20T14Z',
    '2026-11-20T1400Z',
    '20261120T140000Z',
    '2026-W47-1T10:00:00Z',
    '2026-324T10:00:00Z',
    '2026-11-20T14:00:00,5Z',
    '2026-11-20t14:00:00z',
    '2026-11-20T24:00:00Z',
    '2026-11-20T23:59:60Z',
    '2026-11-20T14:00:00+24:00',
  ])('rejects nextStepAt %s', async (nextStepAt) => {
    const body = { ...MINIMAL_BODY, nextStepAt };

    expect(await invalidProperties(body)).toEqual(['nextStepAt']);
  });

  it.each(['userId', 'position', 'id'])(
    'rejects the unknown field %s',
    async (field) => {
      const body = { ...MINIMAL_BODY, [field]: 'x' };

      expect(await invalidProperties(body)).toEqual([field]);
    },
  );

  describe('logoKey', () => {
    it.each([
      ['a 64 character lowercase hex key', LOGO_KEY],
      ['null', null],
    ])('accepts %s', async (_name, logoKey) => {
      expect(await invalidProperties({ ...MINIMAL_BODY, logoKey })).toEqual([]);
    });

    it.each([
      ['an empty string', ''],
      ['uppercase hex', LOGO_KEY.toUpperCase()],
      ['63 characters', LOGO_KEY.slice(1)],
      ['65 characters', `${LOGO_KEY}a`],
      ['a non-hex character', `${LOGO_KEY.slice(1)}g`],
      ['a trailing newline', `${LOGO_KEY}\n`],
      ['surrounding spaces', ` ${LOGO_KEY} `],
      ['an array holding a valid key', [LOGO_KEY]],
      ['a number', 1],
      ['false', false],
    ])('rejects %s', async (_name, logoKey) => {
      expect(await invalidProperties({ ...MINIMAL_BODY, logoKey })).toEqual([
        'logoKey',
      ]);
    });
  });
});
