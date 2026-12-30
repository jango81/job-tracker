import { plainToInstance } from 'class-transformer';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { UpdateApplicationDto } from './update-application.dto.js';

describe('UpdateApplicationDto', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(UpdateApplicationDto, body);

  it('accepts an empty body', async () => {
    expect(await invalidProperties({})).toEqual([]);
  });

  it('accepts a body with only a new company', async () => {
    expect(await invalidProperties({ company: 'Globex' })).toEqual([]);
  });

  it.each(['company', 'role'])('rejects a null %s', async (field) => {
    expect(await invalidProperties({ [field]: null })).toEqual([field]);
  });

  it.each(['company', 'role'])(
    'rejects a whitespace-only %s',
    async (field) => {
      expect(await invalidProperties({ [field]: '  ' })).toEqual([field]);
    },
  );

  it.each(['vacancyUrl', 'nextStepAt', 'nextStepLabel', 'notes'])(
    'accepts a null %s to clear it',
    async (field) => {
      expect(await invalidProperties({ [field]: null })).toEqual([]);
    },
  );

  it('accepts a null logoUrl, which removes the logo', async () => {
    expect(await invalidProperties({ logoUrl: null })).toEqual([]);
  });

  it.each(['https://storage.example.test/company-logos/x.webp', ''])(
    'rejects a logoUrl string %j',
    async (logoUrl) => {
      expect(await invalidProperties({ logoUrl })).toEqual(['logoUrl']);
    },
  );

  it('rejects logoDraftId, which is accepted only on create', async () => {
    const body = { logoDraftId: '9d2c1a7e-3b4f-4c5d-8e6f-7a8b9c0d1e2f' };

    expect(await invalidProperties(body)).toEqual(['logoDraftId']);
  });

  it('keeps the create rules for the fields it inherits', async () => {
    const body = {
      vacancyUrl: 'javascript:alert(1)',
      nextStepAt: '2026-11-20',
    };

    expect(await invalidProperties(body)).toEqual(['nextStepAt', 'vacancyUrl']);
  });

  it('rejects an ISO 8601 week date as nextStepAt', async () => {
    const body = { nextStepAt: '2026-W47-1T10:00:00Z' };

    expect(await invalidProperties(body)).toEqual(['nextStepAt']);
  });

  it('rejects control characters in the fields it inherits', async () => {
    const body = { company: 'Globex\u0000', notes: 'Note\u0007' };

    expect(await invalidProperties(body)).toEqual(['company', 'notes']);
  });

  it('turns empty notes into null, so they clear the field', () => {
    const dto = plainToInstance(UpdateApplicationDto, { notes: '' });

    expect(dto.notes).toBeNull();
  });

  it('trims the fields it inherits', async () => {
    const dto = plainToInstance(UpdateApplicationDto, { company: ' Globex ' });

    expect(dto.company).toBe('Globex');
  });

  it.each([
    ['status', ApplicationStatus.OFFER],
    ['position', 0],
    ['userId', '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c'],
    ['id', '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d'],
  ])('rejects the field %s', async (field, value) => {
    expect(await invalidProperties({ [field]: value })).toEqual([field]);
  });
});
