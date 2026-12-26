import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkNextStepDateTime, nextStepLabelSchema } from './next-step-fields';

const HIDDEN_MESSAGE =
  'This text has hidden characters that cannot be saved. Remove them or type it again.';

/** A small object schema that checks a date and a time with the shared rule, as a dialog would. */
const dateTimeSchema = z
  .object({ when: z.string(), at: z.string() })
  .superRefine((values, ctx) => {
    checkNextStepDateTime(ctx, values.when, values.at, {
      date: 'when',
      time: 'at',
    });
  });

/** The issues of a failed parse, as [path, message] pairs, or [] when the value is valid. */
function issuesOf(
  schema: z.ZodType,
  value: unknown,
): [PropertyKey | undefined, string][] {
  const result = schema.safeParse(value);
  return result.success
    ? []
    : result.error.issues.map((issue) => [issue.path[0], issue.message]);
}

describe('nextStepLabelSchema', () => {
  it('accepts a blank label, because the field is optional', () => {
    expect(nextStepLabelSchema.safeParse('').success).toBe(true);
  });

  it('trims the label before it is submitted', () => {
    expect(nextStepLabelSchema.parse('  Ask Lena about the offer  ')).toBe(
      'Ask Lena about the offer',
    );
  });

  it('accepts a label of exactly 200 characters and rejects one over', () => {
    expect(nextStepLabelSchema.safeParse('a'.repeat(200)).success).toBe(true);
    expect(issuesOf(nextStepLabelSchema, 'a'.repeat(201))).toEqual([
      [undefined, 'Next step must be at most 200 characters.'],
    ]);
  });

  it('checks the length after trimming', () => {
    expect(
      nextStepLabelSchema.safeParse(`  ${'a'.repeat(200)}  `).success,
    ).toBe(true);
  });

  it.each([
    ['a right-to-left override', 'Call\u202Eback'],
    ['a NUL character', 'Call\u0000back'],
    ['a tab', 'Call\tback'],
    ['a line break', 'Call\nback'],
  ])('rejects a label with %s', (_label, value) => {
    expect(issuesOf(nextStepLabelSchema, value)).toEqual([
      [undefined, HIDDEN_MESSAGE],
    ]);
  });
});

describe('checkNextStepDateTime', () => {
  it('accepts a date without a time: the whole day', () => {
    expect(
      issuesOf(dateTimeSchema, { when: '2026-11-20', at: '' }),
    ).toStrictEqual([]);
  });

  it('accepts a date with a time', () => {
    expect(
      issuesOf(dateTimeSchema, { when: '2026-11-20', at: '14:30' }),
    ).toStrictEqual([]);
  });

  it('accepts both empty', () => {
    expect(issuesOf(dateTimeSchema, { when: '', at: '' })).toStrictEqual([]);
  });

  it('asks for a date when a time is set without one, on the date path', () => {
    expect(issuesOf(dateTimeSchema, { when: '', at: '14:30' })).toStrictEqual([
      ['when', 'Choose a date for this time.'],
    ]);
  });

  it('rejects a date that does not exist, such as February 31', () => {
    expect(
      issuesOf(dateTimeSchema, { when: '2026-02-31', at: '' }),
    ).toStrictEqual([['when', 'Enter a full, valid date.']]);
  });

  it.each(['14:3', '25:00', '14:60', '2:30 PM', '14:30:00'])(
    'rejects the malformed time %s on the time path',
    (time) => {
      expect(
        issuesOf(dateTimeSchema, { when: '2026-11-20', at: time }),
      ).toStrictEqual([['at', 'Enter a full, valid time, or clear it.']]);
    },
  );

  it('reports the date and the time issues on the paths it was given', () => {
    const renamed = z
      .object({ due: z.string(), hour: z.string() })
      .superRefine((values, ctx) => {
        checkNextStepDateTime(ctx, values.due, values.hour, {
          date: 'due',
          time: 'hour',
        });
      });

    expect(issuesOf(renamed, { due: '2026-02-31', hour: '25:00' })).toEqual([
      ['due', 'Enter a full, valid date.'],
      ['hour', 'Enter a full, valid time, or clear it.'],
    ]);
  });
});
