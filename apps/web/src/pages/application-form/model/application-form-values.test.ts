import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApplication } from '../../../../test/msw/handlers/application';
import type { ApplicationFormValues } from './application-form.schema';
import {
  createDefaultValues,
  toCreateApplicationBody,
  toFormValues,
  toUpdateApplicationBody,
} from './application-form-values';

// Times are checked in Berlin (UTC+1 in November): 14:30 local is 13:30 UTC.
beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/Berlin');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const FILLED: ApplicationFormValues = {
  company: ' Lumo Health ',
  role: ' Software Engineer ',
  vacancyUrl: ' https://lumo.example/jobs/1 ',
  stage: 'interview',
  nextStepLabel: ' Technical interview ',
  nextStepDate: '2026-11-20',
  nextStepTime: '14:30',
  notes: 'Bring the case study.',
};

describe('createDefaultValues', () => {
  it('starts every field empty and takes the given stage', () => {
    expect(createDefaultValues('applied')).toEqual({
      company: '',
      role: '',
      vacancyUrl: '',
      stage: 'applied',
      nextStepLabel: '',
      nextStepDate: '',
      nextStepTime: '',
      notes: '',
    });
  });
});

describe('toCreateApplicationBody', () => {
  it('sends the draft id of a shown logo as logoDraftId', () => {
    const DRAFT_ID = '7d0c2a64-3b1e-4f8a-9c57-2e4b6a1d8f90';

    expect(toCreateApplicationBody(FILLED, DRAFT_ID)).toMatchObject({
      logoDraftId: DRAFT_ID,
    });
  });

  it('leaves the logo key out entirely when no logo is shown', () => {
    expect(toCreateApplicationBody(FILLED)).not.toHaveProperty('logoDraftId');
    expect(toCreateApplicationBody(FILLED, null)).not.toHaveProperty(
      'logoDraftId',
    );
  });

  it('trims the text, converts the date and time to an instant and sends the stage', () => {
    expect(toCreateApplicationBody(FILLED)).toEqual({
      company: 'Lumo Health',
      role: 'Software Engineer',
      vacancyUrl: 'https://lumo.example/jobs/1',
      status: 'interview',
      nextStepAt: '2026-11-20T13:30:00.000Z',
      nextStepLabel: 'Technical interview',
      notes: 'Bring the case study.',
    });
  });

  it('sends blank optional fields as null', () => {
    const body = toCreateApplicationBody({
      ...FILLED,
      vacancyUrl: '   ',
      nextStepLabel: '',
      nextStepDate: '',
      nextStepTime: '',
      notes: ' \n ',
    });

    expect(body).toMatchObject({
      vacancyUrl: null,
      nextStepLabel: null,
      nextStepAt: null,
      notes: null,
    });
  });

  it('keeps the notes as typed, with their spaces and line breaks', () => {
    const body = toCreateApplicationBody({
      ...FILLED,
      notes: '  Line one\nLine two  ',
    });

    expect(body.notes).toBe('  Line one\nLine two  ');
  });

  it('sends a date without a time as local midnight, the whole day', () => {
    const body = toCreateApplicationBody({ ...FILLED, nextStepTime: '' });

    // Berlin midnight of the 20th is 23:00 UTC of the 19th.
    expect(body.nextStepAt).toBe('2026-11-19T23:00:00.000Z');
  });

  it('sends no next step when the date is empty, even with a time', () => {
    const body = toCreateApplicationBody({
      ...FILLED,
      nextStepDate: '',
      nextStepTime: '14:30',
    });

    expect(body.nextStepAt).toBeNull();
  });

  it('sends the stage of a new application even when it is the default', () => {
    const body = toCreateApplicationBody({
      ...createDefaultValues('applied'),
      company: 'Acme',
      role: 'Developer',
    });

    expect(body).toHaveProperty('status', 'applied');
  });
});

describe('toUpdateApplicationBody', () => {
  it('sends logoUrl null only when the saved logo was removed', () => {
    expect(toUpdateApplicationBody(FILLED, true)).toMatchObject({
      logoUrl: null,
    });
  });

  it('leaves the logo key out entirely when the saved logo stays', () => {
    expect(toUpdateApplicationBody(FILLED)).not.toHaveProperty('logoUrl');
    expect(toUpdateApplicationBody(FILLED, false)).not.toHaveProperty(
      'logoUrl',
    );
  });

  it('sends the same fields without a status, because the stage never changes on update', () => {
    const body = toUpdateApplicationBody(FILLED);

    expect(body).toEqual({
      company: 'Lumo Health',
      role: 'Software Engineer',
      vacancyUrl: 'https://lumo.example/jobs/1',
      nextStepAt: '2026-11-20T13:30:00.000Z',
      nextStepLabel: 'Technical interview',
      notes: 'Bring the case study.',
    });
    expect(body).not.toHaveProperty('status');
  });
});

describe('toFormValues', () => {
  it('gives the local date and time of the next step and the stage of the application', () => {
    const application = buildApplication({
      status: 'offer',
      vacancyUrl: 'https://lumo.example/jobs/1',
      nextStepAt: '2026-11-20T13:30:00.000Z',
      nextStepLabel: 'Technical interview',
      notes: 'Bring the case study.',
    });

    expect(toFormValues(application)).toEqual({
      company: 'Acme Corp',
      role: 'Backend Developer',
      vacancyUrl: 'https://lumo.example/jobs/1',
      stage: 'offer',
      nextStepLabel: 'Technical interview',
      nextStepDate: '2026-11-20',
      nextStepTime: '14:30',
      notes: 'Bring the case study.',
    });
  });

  it('gives an empty time for a next step at local midnight', () => {
    const values = toFormValues(
      buildApplication({ nextStepAt: '2026-11-19T23:00:00.000Z' }),
    );

    expect(values).toMatchObject({
      nextStepDate: '2026-11-20',
      nextStepTime: '',
    });
  });

  it('gives empty strings for the fields the application does not have', () => {
    expect(toFormValues(buildApplication())).toMatchObject({
      vacancyUrl: '',
      nextStepLabel: '',
      nextStepDate: '',
      nextStepTime: '',
      notes: '',
    });
  });
});
