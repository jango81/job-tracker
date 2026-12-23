import { describe, expect, it } from 'vitest';
import {
  addNextStepFormSchema,
  rescheduleFormSchema,
} from './next-step-form.schema';

const BASE = {
  nextStepLabel: '',
  nextStepDate: '2026-11-20',
  nextStepTime: '',
};

/** The issues of a parse as [path, message] pairs, or [] when the values are valid. */
function issuesOf(
  schema: typeof rescheduleFormSchema,
  values: Partial<typeof BASE>,
) {
  const result = schema.safeParse({ ...BASE, ...values });
  return result.success
    ? []
    : result.error.issues.map((issue) => [issue.path[0], issue.message]);
}

describe('rescheduleFormSchema', () => {
  it('accepts a date with or without a time', () => {
    expect(issuesOf(rescheduleFormSchema, {})).toStrictEqual([]);
    expect(
      issuesOf(rescheduleFormSchema, { nextStepTime: '14:30' }),
    ).toStrictEqual([]);
  });

  it('requires a date', () => {
    expect(issuesOf(rescheduleFormSchema, { nextStepDate: '' })).toStrictEqual([
      ['nextStepDate', 'Choose a date.'],
    ]);
  });

  it('asks for a date when only a time is given, on the date field', () => {
    expect(
      issuesOf(rescheduleFormSchema, {
        nextStepDate: '',
        nextStepTime: '14:30',
      }),
    ).toStrictEqual([['nextStepDate', 'Choose a date.']]);
  });

  it('rejects a date that does not exist, and a malformed time', () => {
    expect(
      issuesOf(rescheduleFormSchema, { nextStepDate: '2026-02-31' }),
    ).toStrictEqual([['nextStepDate', 'Enter a full, valid date.']]);
    expect(
      issuesOf(rescheduleFormSchema, { nextStepTime: '25:00' }),
    ).toStrictEqual([
      ['nextStepTime', 'Enter a full, valid time, or clear it.'],
    ]);
  });

  it('accepts a past date, because a next step can be overdue', () => {
    expect(
      issuesOf(rescheduleFormSchema, { nextStepDate: '2020-01-02' }),
    ).toStrictEqual([]);
  });
});

describe('addNextStepFormSchema', () => {
  it('accepts a blank label, and trims a label before it is checked', () => {
    expect(
      issuesOf(addNextStepFormSchema, { nextStepLabel: '' }),
    ).toStrictEqual([]);
    const result = addNextStepFormSchema.parse({
      ...BASE,
      nextStepLabel: '  Call back  ',
    });
    expect(result.nextStepLabel).toBe('Call back');
  });

  it('rejects a label of more than 200 characters', () => {
    expect(
      issuesOf(addNextStepFormSchema, { nextStepLabel: 'a'.repeat(201) }),
    ).toStrictEqual([
      ['nextStepLabel', 'Next step must be at most 200 characters.'],
    ]);
  });

  it('requires a date', () => {
    expect(issuesOf(addNextStepFormSchema, { nextStepDate: '' })).toStrictEqual(
      [['nextStepDate', 'Choose a date.']],
    );
  });
});
