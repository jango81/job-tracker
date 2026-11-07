import {
  APPLICATION_COMPANY,
  APPLICATION_CREATED_AT,
  APPLICATION_ID,
  APPLICATION_ROLE,
  APPLICATION_VACANCY_URL,
  buildApplication,
} from '../../../test/builders/application.builder.js';
import { USER_ID } from '../../../test/builders/user.builder.js';
import { ApplicationResponseDto } from '../dto/application-response.dto.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { ApplicationMapper } from './application.mapper.js';

/** Next step of the application in the full mapping test. */
const NEXT_STEP_AT = new Date('2026-11-20T13:00:00.000Z');

/** Last change of the application in the full mapping test. */
const UPDATED_AT = new Date('2026-02-03T12:30:00.000Z');

describe('ApplicationMapper.toResponse', () => {
  const mapper = new ApplicationMapper();

  it('returns an ApplicationResponseDto with every public field', () => {
    const application = buildApplication({
      status: ApplicationStatus.INTERVIEW,
      boardOrder: 3,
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
        boardOrder: 3,
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: 'Technical interview',
        notes: 'Bring the portfolio.',
        createdAt: APPLICATION_CREATED_AT,
        updatedAt: UPDATED_AT,
      }),
    );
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
