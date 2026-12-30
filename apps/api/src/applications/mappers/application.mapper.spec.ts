import {
  APPLICATION_COMPANY,
  APPLICATION_CREATED_AT,
  APPLICATION_ID,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
  buildApplication,
} from '../../../test/builders/application.builder.js';
import {
  buildLogoUrlBuilder,
  buildLogoUrlBuilderWithStorageOff,
  LOGO_KEY,
  LOGO_PUBLIC_URL,
} from '../../../test/builders/logo.builder.js';
import { USER_ID } from '../../../test/builders/user.builder.js';
import { ApplicationDetailResponseDto } from '../dto/application-detail-response.dto.js';
import { ApplicationResponseDto } from '../dto/application-response.dto.js';
import { CreateApplicationDto } from '../dto/create-application.dto.js';
import { UpdateApplicationDto } from '../dto/update-application.dto.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { ApplicationMapper } from './application.mapper.js';

/** Next step of the application in the full mapping test. */
const NEXT_STEP_AT = new Date('2026-11-20T13:00:00.000Z');

/** Next step sent with an offset, the same moment as `NEXT_STEP_AT`. */
const NEXT_STEP_AT_WITH_OFFSET = '2026-11-20T14:00:00+01:00';

/** An ISO 8601 week date: valid ISO 8601 that `new Date()` cannot parse. */
const UNPARSEABLE_NEXT_STEP_AT = '2026-W47-1T10:00:00Z';

/** Builds a create body without validation, as the mapper receives it. */
const buildCreateDto = (
  overrides: Partial<CreateApplicationDto> = {},
): CreateApplicationDto =>
  Object.assign(new CreateApplicationDto(), {
    company: APPLICATION_COMPANY,
    role: APPLICATION_ROLE,
    ...overrides,
  });

/** Last change of the application in the full mapping test. */
const UPDATED_AT = new Date('2026-02-03T12:30:00.000Z');

describe('ApplicationMapper.toResponse', () => {
  const mapper = new ApplicationMapper(buildLogoUrlBuilder());

  it('returns an ApplicationResponseDto with every public field', () => {
    const application = buildApplication({
      status: ApplicationStatus.INTERVIEW,
      position: 3,
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: 'Technical interview',
      notes: 'Bring the portfolio.',
      updatedAt: UPDATED_AT,
    });

    const dto = mapper.toResponse(application);

    expect(dto).toStrictEqual(
      Object.assign(new ApplicationResponseDto(), {
        id: APPLICATION_ID,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        vacancyUrl: APPLICATION_VACANCY_URL,
        status: ApplicationStatus.INTERVIEW,
        position: 3,
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: 'Technical interview',
        notes: 'Bring the portfolio.',
        logoUrl: null,
        createdAt: APPLICATION_CREATED_AT,
        updatedAt: UPDATED_AT,
      }),
    );
  });

  it('returns the public address of the stored logo key', () => {
    const dto = mapper.toResponse(buildApplication({ logoKey: LOGO_KEY }));

    expect(dto.logoUrl).toBe(`${LOGO_PUBLIC_URL}/${LOGO_KEY}.webp`);
  });

  it('returns null logoUrl for an application without a logo key', () => {
    const dto = mapper.toResponse(buildApplication({ logoKey: null }));

    expect(dto.logoUrl).toBeNull();
  });

  it('returns null logoUrl for a stored logo key while storage is off', () => {
    const offMapper = new ApplicationMapper(
      buildLogoUrlBuilderWithStorageOff(),
    );

    const dto = offMapper.toResponse(buildApplication({ logoKey: LOGO_KEY }));

    expect(dto.logoUrl).toBeNull();
  });

  it('never exposes the logo key as its own field', () => {
    const dto = mapper.toResponse(buildApplication({ logoKey: LOGO_KEY }));

    expect(dto).not.toHaveProperty('logoKey');
  });

  it('keeps unset optional fields as null', () => {
    const dto = mapper.toResponse(buildApplication({ vacancyUrl: null }));

    expect(dto).toMatchObject({
      vacancyUrl: null,
      nextStepAt: null,
      nextStepLabel: null,
      notes: null,
    });
  });

  it('never includes the owner id', () => {
    const dto = mapper.toResponse(buildApplication());

    expect(JSON.stringify(dto)).not.toContain(USER_ID);
  });
});

describe('ApplicationMapper.toDetailResponse', () => {
  const mapper = new ApplicationMapper(buildLogoUrlBuilder());

  it('returns the public fields with the given contacts in the given order', () => {
    const contacts = [
      { id: 'first', name: 'Jane Recruiter' },
      { id: 'second', name: 'John Hiring' },
    ].map((contact) => ({
      ...contact,
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
      createdAt: APPLICATION_CREATED_AT,
      updatedAt: APPLICATION_CREATED_AT,
    }));

    const dto = mapper.toDetailResponse(buildApplication(), contacts);

    expect(dto).toStrictEqual(
      Object.assign(new ApplicationDetailResponseDto(), {
        id: APPLICATION_ID,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        vacancyUrl: APPLICATION_VACANCY_URL,
        status: ApplicationStatus.APPLIED,
        position: 0,
        nextStepAt: null,
        nextStepLabel: null,
        notes: null,
        logoUrl: null,
        createdAt: APPLICATION_CREATED_AT,
        updatedAt: APPLICATION_CREATED_AT,
        contacts,
      }),
    );
  });

  it('never includes the owner id', () => {
    const dto = mapper.toDetailResponse(buildApplication(), []);

    expect(JSON.stringify(dto)).not.toContain(USER_ID);
  });
});

describe('ApplicationMapper.toNewApplication', () => {
  const mapper = new ApplicationMapper(buildLogoUrlBuilder());

  it('returns every body field with nextStepAt as the same moment', () => {
    const dto = buildCreateDto({
      vacancyUrl: APPLICATION_VACANCY_URL,
      nextStepAt: NEXT_STEP_AT_WITH_OFFSET,
      nextStepLabel: 'Technical interview',
      notes: 'Bring the portfolio.',
    });

    const values = mapper.toNewApplication(dto);

    expect(values).toStrictEqual({
      company: APPLICATION_COMPANY,
      role: APPLICATION_ROLE,
      vacancyUrl: APPLICATION_VACANCY_URL,
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: 'Technical interview',
      notes: 'Bring the portfolio.',
    });
  });

  it('sets omitted optional fields to null', () => {
    const values = mapper.toNewApplication(buildCreateDto());

    expect(values).toMatchObject({
      vacancyUrl: null,
      nextStepAt: null,
      nextStepLabel: null,
      notes: null,
    });
  });

  it('keeps nextStepAt at millisecond precision', () => {
    const dto = buildCreateDto({
      nextStepAt: '2026-11-20T13:00:00.123456789Z',
    });

    const values = mapper.toNewApplication(dto);

    expect(values.nextStepAt).toEqual(new Date('2026-11-20T13:00:00.123Z'));
  });

  it('throws instead of returning an Invalid Date for an unparseable nextStepAt', () => {
    const dto = buildCreateDto({ nextStepAt: UNPARSEABLE_NEXT_STEP_AT });

    const toNewApplication = () => mapper.toNewApplication(dto);

    expect(toNewApplication).toThrow('not a parseable date-time');
  });
});

describe('ApplicationMapper.toChanges', () => {
  const mapper = new ApplicationMapper(buildLogoUrlBuilder());

  it('converts nextStepAt to the same moment as a Date', () => {
    const dto = Object.assign(new UpdateApplicationDto(), {
      nextStepAt: NEXT_STEP_AT_WITH_OFFSET,
    });

    expect(mapper.toChanges(dto)).toStrictEqual({ nextStepAt: NEXT_STEP_AT });
  });

  it('keeps a null nextStepAt to clear the field', () => {
    const dto = Object.assign(new UpdateApplicationDto(), { nextStepAt: null });

    expect(mapper.toChanges(dto)).toStrictEqual({ nextStepAt: null });
  });

  it('throws instead of returning an Invalid Date for an unparseable nextStepAt', () => {
    const dto = Object.assign(new UpdateApplicationDto(), {
      nextStepAt: UNPARSEABLE_NEXT_STEP_AT,
    });

    const toChanges = () => mapper.toChanges(dto);

    expect(toChanges).toThrow('not a parseable date-time');
  });

  it('clears the logo key for a null logoUrl', () => {
    const dto = Object.assign(new UpdateApplicationDto(), { logoUrl: null });

    expect(mapper.toChanges(dto)).toStrictEqual({ logoKey: null });
  });

  it.each([
    ['company', 'Globex'],
    ['role', 'Staff Engineer'],
    ['vacancyUrl', 'https://globex.example/jobs/7'],
    ['nextStepLabel', 'Phone screen'],
    ['notes', 'Ask about the team size.'],
  ] as const)('copies %s as is', (field, value) => {
    const dto = Object.assign(new UpdateApplicationDto(), { [field]: value });

    expect(mapper.toChanges(dto)).toStrictEqual({ [field]: value });
  });

  it.each(['vacancyUrl', 'nextStepLabel', 'notes'] as const)(
    'keeps a null %s to clear the field',
    (field) => {
      const dto = Object.assign(new UpdateApplicationDto(), { [field]: null });

      expect(mapper.toChanges(dto)).toStrictEqual({ [field]: null });
    },
  );

  it('returns an empty object for an empty body', () => {
    const changes = mapper.toChanges(new UpdateApplicationDto());

    expect(changes).toStrictEqual({});
  });

  it('omits fields that are absent from the body', () => {
    const dto = Object.assign(new UpdateApplicationDto(), {
      company: 'Globex',
    });

    expect(mapper.toChanges(dto)).toStrictEqual({ company: 'Globex' });
  });

  it('never copies properties outside the editable set', () => {
    const dto = Object.assign(new UpdateApplicationDto(), {
      company: 'Globex',
      status: ApplicationStatus.OFFER,
      position: 5,
      userId: USER_ID,
      id: APPLICATION_ID,
    });

    expect(mapper.toChanges(dto)).toStrictEqual({ company: 'Globex' });
  });
});
