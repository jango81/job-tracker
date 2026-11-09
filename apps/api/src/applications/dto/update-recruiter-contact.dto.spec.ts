import { plainToInstance } from 'class-transformer';
import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { UpdateRecruiterContactDto } from './update-recruiter-contact.dto.js';

describe('UpdateRecruiterContactDto', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(UpdateRecruiterContactDto, body);

  it('accepts an empty body', async () => {
    expect(await invalidProperties({})).toEqual([]);
  });

  it('accepts a body with only a new phone', async () => {
    expect(await invalidProperties({ phone: '+380 67 765 43 21' })).toEqual([]);
  });

  it('rejects a null name', async () => {
    expect(await invalidProperties({ name: null })).toEqual(['name']);
  });

  it('rejects a whitespace-only name', async () => {
    expect(await invalidProperties({ name: '   ' })).toEqual(['name']);
  });

  it.each(['email', 'phone', 'profileUrl', 'note'])(
    'accepts a null %s to clear it',
    async (field) => {
      expect(await invalidProperties({ [field]: null })).toEqual([]);
    },
  );

  it('keeps the create rules for the fields it inherits', async () => {
    const body = {
      email: 'not an email',
      phone: 'call me',
      profileUrl: 'javascript:alert(1)',
    };

    expect(await invalidProperties(body)).toEqual([
      'email',
      'phone',
      'profileUrl',
    ]);
  });

  it('turns an empty note into null, so it clears the field', () => {
    const dto = plainToInstance(UpdateRecruiterContactDto, { note: '' });

    expect(dto.note).toBeNull();
  });

  it('trims the fields it inherits', () => {
    const dto = plainToInstance(UpdateRecruiterContactDto, {
      name: ' John Hiring ',
    });

    expect(dto.name).toBe('John Hiring');
  });

  it.each([
    ['id', '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d'],
    ['applicationId', '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d'],
    ['userId', '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c'],
  ])('rejects the field %s', async (field, value) => {
    expect(await invalidProperties({ [field]: value })).toEqual([field]);
  });
});
