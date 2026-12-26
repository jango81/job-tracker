import { describe, expect, it } from 'vitest';
import { ProblemDetailsError } from '@/shared/api';
import { describeContactSaveFailure } from './contact-save-errors';

function problem(
  status: number,
  errorType: string,
  errors?: { pointer: string; detail: string }[],
): ProblemDetailsError {
  return new ProblemDetailsError({
    type: `https://job-tracker.example/errors/${errorType}`,
    title: errorType,
    status,
    instance: '/api/v1/applications/x/contacts',
    requestId: 'test-request-id',
    ...(errors ? { errors } : {}),
  });
}

describe('describeContactSaveFailure', () => {
  it('puts each named field error on its field, in form order, with our own text', () => {
    const failure = describeContactSaveFailure(
      problem(400, 'validation-error', [
        { pointer: '#/note', detail: 'server text that must not show' },
        { pointer: '#/email', detail: 'server text that must not show' },
        { pointer: '#/email', detail: 'a second problem of the same field' },
      ]),
    );

    expect(failure).toEqual({
      fields: [
        { field: 'email', message: 'Check the email address and try again.' },
        { field: 'note', message: 'Check the note and try again.' },
      ],
    });
  });

  it('shows the general alert when a pointer names no field, next to the fields that did land', () => {
    const failure = describeContactSaveFailure(
      problem(400, 'validation-error', [
        { pointer: '#/name', detail: 'x' },
        { pointer: '#/contacts/0', detail: 'x' },
      ]),
    );

    expect(failure.fields.map((field) => field.field)).toEqual(['name']);
    expect(failure.alert).toBe(
      'Some details could not be accepted. Check the form and try again.',
    );
  });

  it('shows the general alert alone when no pointer names a field', () => {
    const failure = describeContactSaveFailure(
      problem(400, 'validation-error', [
        { pointer: '#/__proto__', detail: 'x' },
      ]),
    );

    expect(failure).toEqual({
      fields: [],
      alert:
        'Some details could not be accepted. Check the form and try again.',
    });
  });

  it('shows the limit reason for a conflict', () => {
    expect(describeContactSaveFailure(problem(409, 'conflict'))).toEqual({
      fields: [],
      alert:
        'An application can have at most 20 contacts. Delete one to add another.',
    });
  });

  it('shows that the application is gone for application-not-found', () => {
    expect(
      describeContactSaveFailure(problem(404, 'application-not-found')).alert,
    ).toBe('This application no longer exists. It may have been deleted.');
  });

  it('shows the rate limit text for a rate-limited answer', () => {
    expect(describeContactSaveFailure(problem(429, 'rate-limited')).alert).toBe(
      'Too many requests. Wait a minute and try again.',
    );
  });

  it('shows the save failure text for a server error, and the network text for a network failure', () => {
    expect(describeContactSaveFailure(problem(500, 'internal')).alert).toBe(
      "Couldn't save the contact. Try again.",
    );
    expect(
      describeContactSaveFailure(new TypeError('Failed to fetch')).alert,
    ).toBe("Couldn't save the contact. Try again.");
  });
});
