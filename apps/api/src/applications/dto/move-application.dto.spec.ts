import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { MoveApplicationDto } from './move-application.dto.js';

/** A valid body: both fields are required. */
const VALID_BODY = { status: ApplicationStatus.INTERVIEW, position: 2 };

describe('MoveApplicationDto', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(MoveApplicationDto, body);

  it('accepts a status and a position', async () => {
    expect(await invalidProperties(VALID_BODY)).toEqual([]);
  });

  it('accepts position 0', async () => {
    expect(await invalidProperties({ ...VALID_BODY, position: 0 })).toEqual([]);
  });

  it.each(Object.values(ApplicationStatus))(
    'accepts the status %s',
    async (status) => {
      expect(await invalidProperties({ ...VALID_BODY, status })).toEqual([]);
    },
  );

  it('rejects an empty body', async () => {
    expect(await invalidProperties({})).toEqual(['position', 'status']);
  });

  it('rejects a body without status', async () => {
    expect(await invalidProperties({ position: 2 })).toEqual(['status']);
  });

  it('rejects a body without position', async () => {
    expect(
      await invalidProperties({ status: ApplicationStatus.INTERVIEW }),
    ).toEqual(['position']);
  });

  it.each(['archived', '', 'INTERVIEW', null, 3])(
    'rejects the status %j',
    async (status) => {
      expect(await invalidProperties({ ...VALID_BODY, status })).toEqual([
        'status',
      ]);
    },
  );

  it.each([-1, 1.5, 0.1, '2', null, true, Number.NaN])(
    'rejects the position %j',
    async (position) => {
      expect(await invalidProperties({ ...VALID_BODY, position })).toEqual([
        'position',
      ]);
    },
  );

  it.each(['userId', 'boardOrder', 'id'])(
    'rejects the unknown field %s',
    async (field) => {
      const body = { ...VALID_BODY, [field]: 'x' };

      expect(await invalidProperties(body)).toEqual([field]);
    },
  );
});
