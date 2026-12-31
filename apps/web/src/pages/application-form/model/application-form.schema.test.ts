import { describe, expect, it } from 'vitest';
import {
  applicationFormSchema,
  type ApplicationFormValues,
} from './application-form.schema';

type TextField = 'company' | 'role' | 'vacancyUrl' | 'nextStepLabel' | 'notes';

const VALID: ApplicationFormValues = {
  company: 'Lumo Health',
  role: 'Software Engineer',
  vacancyUrl: '',
  stage: 'applied',
  nextStepLabel: '',
  nextStepDate: '',
  nextStepTime: '',
  notes: '',
  logoKey: null,
};

const HIDDEN_MESSAGE =
  'This text has hidden characters that cannot be saved. Remove them or type it again.';

/** The first message the schema gives for one field, or undefined when that field is valid. */
function messageFor(field: TextField, value: string): string | undefined {
  const result = applicationFormSchema.safeParse({ ...VALID, [field]: value });
  if (result.success) {
    return undefined;
  }
  return result.error.issues.find((issue) => issue.path[0] === field)?.message;
}

/** The trimmed value the schema hands to the submit, or undefined when the values are invalid. */
function parsedField(field: TextField, value: string): string | undefined {
  const result = applicationFormSchema.safeParse({ ...VALID, [field]: value });
  return result.success ? result.data[field] : undefined;
}

describe('applicationFormSchema: company and role', () => {
  it.each(['company', 'role'] as const)(
    'asks for %s when it is empty or only spaces',
    (field) => {
      const message =
        field === 'company'
          ? 'Enter the company name.'
          : 'Enter the role title.';

      expect(messageFor(field, '')).toBe(message);
      expect(messageFor(field, '   ')).toBe(message);
    },
  );

  it('trims the company before it is checked and submitted', () => {
    expect(parsedField('company', '  Lumo Health  ')).toBe('Lumo Health');
  });

  it('accepts a company of exactly 200 characters', () => {
    expect(messageFor('company', 'a'.repeat(200))).toBeUndefined();
  });

  it('rejects a company one character over the limit', () => {
    expect(messageFor('company', 'a'.repeat(201))).toBe(
      'Company must be at most 200 characters.',
    );
  });

  it('accepts a role of exactly 200 characters', () => {
    expect(messageFor('role', 'a'.repeat(200))).toBeUndefined();
  });

  it('rejects a role one character over the limit', () => {
    expect(messageFor('role', 'a'.repeat(201))).toBe(
      'Role must be at most 200 characters.',
    );
  });

  it('counts an emoji as one character, as the API does', () => {
    expect(messageFor('company', '\u{1F600}'.repeat(200))).toBeUndefined();
    expect(messageFor('company', '\u{1F600}'.repeat(201))).toBe(
      'Company must be at most 200 characters.',
    );
  });
});

describe('applicationFormSchema: vacancy link', () => {
  it.each([
    ['blank', ''],
    ['only spaces', '   '],
    ['http', 'http://lumo.example/jobs/1'],
    ['https', 'https://lumo.example/jobs/1'],
    ['uppercase scheme', 'HTTPS://LUMO.EXAMPLE/JOBS/1'],
    ['an IP address host', 'https://192.0.2.10/jobs/1'],
    ['an @ in the path', 'https://lumo.example/people/@jane'],
    ['an @ in the query', 'https://lumo.example/jobs?ref=a@b'],
  ])('accepts a link that is %s', (_label, value) => {
    expect(messageFor('vacancyUrl', value)).toBeUndefined();
  });

  it('trims the link before it is submitted', () => {
    expect(parsedField('vacancyUrl', '  https://lumo.example/jobs/1  ')).toBe(
      'https://lumo.example/jobs/1',
    );
  });

  it.each([
    ['no scheme', 'lumo.example/jobs/1'],
    ['a scheme without slashes', 'https:example.com'],
    ['a javascript: scheme', 'javascript:alert(1)'],
    ['a scheme with a space after it', 'https:// lumo.example'],
  ])('asks for a full https link when the link has %s', (_label, value) => {
    expect(messageFor('vacancyUrl', value)).toBe(
      'Enter a full link that starts with https://',
    );
  });

  it('rejects a link with a space inside', () => {
    expect(messageFor('vacancyUrl', 'https://lumo.example/my jobs')).toBe(
      'Remove the spaces and the < > characters from the link.',
    );
  });

  it('rejects a link with angle brackets', () => {
    expect(messageFor('vacancyUrl', 'https://lumo.example/<job>')).toBe(
      'Remove the spaces and the < > characters from the link.',
    );
  });

  it('rejects a link with a user name and password', () => {
    expect(messageFor('vacancyUrl', 'https://jane:secret@lumo.example')).toBe(
      'Remove the user name and password from the link.',
    );
    expect(messageFor('vacancyUrl', 'https://jane@lumo.example')).toBe(
      'Remove the user name and password from the link.',
    );
  });

  it('accepts a link of exactly 2048 characters and rejects one over', () => {
    const prefix = 'https://lumo.example/';
    const atLimit = prefix + 'a'.repeat(2048 - prefix.length);

    expect(atLimit).toHaveLength(2048);
    expect(messageFor('vacancyUrl', atLimit)).toBeUndefined();
    expect(messageFor('vacancyUrl', `${atLimit}a`)).toBe(
      'Link must be at most 2048 characters.',
    );
  });

  it('reports the length before the format when both are broken', () => {
    expect(messageFor('vacancyUrl', 'x'.repeat(2049))).toBe(
      'Link must be at most 2048 characters.',
    );
  });
});

describe('applicationFormSchema: next step label', () => {
  it('accepts a blank label', () => {
    expect(messageFor('nextStepLabel', '')).toBeUndefined();
  });

  it('accepts a label of exactly 200 characters and rejects one over', () => {
    expect(messageFor('nextStepLabel', 'a'.repeat(200))).toBeUndefined();
    expect(messageFor('nextStepLabel', 'a'.repeat(201))).toBe(
      'Next step must be at most 200 characters.',
    );
  });

  it('checks the length after trimming', () => {
    expect(
      messageFor('nextStepLabel', `  ${'a'.repeat(200)}  `),
    ).toBeUndefined();
  });
});

describe('applicationFormSchema: notes', () => {
  it('keeps the notes as typed, without trimming', () => {
    expect(parsedField('notes', '  Bring the case study.  \n')).toBe(
      '  Bring the case study.  \n',
    );
  });

  it('accepts notes of exactly 10000 characters and rejects one over', () => {
    expect(messageFor('notes', 'a'.repeat(10_000))).toBeUndefined();
    expect(messageFor('notes', 'a'.repeat(10_001))).toBe(
      'Notes must be at most 10000 characters.',
    );
  });

  it('accepts line breaks and tabs', () => {
    expect(
      messageFor('notes', 'Line one\r\nLine two\n\tindented'),
    ).toBeUndefined();
  });
});

describe('applicationFormSchema: hidden characters', () => {
  it.each([
    ['a right-to-left override (U+202E)', 'Acme\u202Egnp.exe'],
    ['a NUL character', 'Acme\u0000'],
    ['a zero-width left-to-right mark (U+200E)', 'Acme\u200E'],
  ])('rejects a single-line field with %s', (_label, value) => {
    expect(messageFor('company', value)).toBe(HIDDEN_MESSAGE);
    expect(messageFor('role', value)).toBe(HIDDEN_MESSAGE);
    expect(messageFor('nextStepLabel', value)).toBe(HIDDEN_MESSAGE);
  });

  it('rejects a bidi override in the link', () => {
    expect(messageFor('vacancyUrl', 'https://lumo.example/\u202Ejobs')).toBe(
      HIDDEN_MESSAGE,
    );
  });

  it('rejects a NUL character in the link', () => {
    expect(messageFor('vacancyUrl', 'https://lumo.example/\u0000')).toBe(
      HIDDEN_MESSAGE,
    );
  });

  it('rejects a bidi override in notes', () => {
    expect(messageFor('notes', 'Salary \u202E')).toBe(HIDDEN_MESSAGE);
  });

  it('rejects a NUL character in notes', () => {
    expect(messageFor('notes', 'Salary\u0000')).toBe(HIDDEN_MESSAGE);
  });

  it('rejects a tab in a single-line field', () => {
    expect(messageFor('company', 'Lumo\tHealth')).toBe(HIDDEN_MESSAGE);
  });

  it('rejects a line break in a single-line field', () => {
    expect(messageFor('role', 'Software\nEngineer')).toBe(HIDDEN_MESSAGE);
  });
});

describe('applicationFormSchema: next step date and time', () => {
  /** The first message for one field, given the values to check, or undefined when it is valid. */
  function messageOf(
    field: 'nextStepDate' | 'nextStepTime',
    values: Partial<ApplicationFormValues>,
  ): string | undefined {
    const result = applicationFormSchema.safeParse({ ...VALID, ...values });
    if (result.success) {
      return undefined;
    }
    return result.error.issues.find((issue) => issue.path[0] === field)
      ?.message;
  }

  it('asks for a date when a time is set without one', () => {
    expect(
      messageOf('nextStepDate', { nextStepDate: '', nextStepTime: '14:30' }),
    ).toBe('Choose a date for this time.');
  });

  it('rejects a date that does not exist, such as February 31', () => {
    expect(messageOf('nextStepDate', { nextStepDate: '2026-02-31' })).toBe(
      'Enter a full, valid date.',
    );
  });

  it('rejects a date with a five-digit year', () => {
    expect(messageOf('nextStepDate', { nextStepDate: '20261-11-20' })).toBe(
      'Enter a full, valid date.',
    );
  });

  it('accepts a date without a time: the whole day', () => {
    const result = applicationFormSchema.safeParse({
      ...VALID,
      nextStepDate: '2026-11-20',
      nextStepTime: '',
    });

    expect(result.success).toBe(true);
  });

  it.each(['14:3', '25:00', '14:60', '2:30 PM', '14:30:00'])(
    'rejects the malformed time %s',
    (time) => {
      expect(
        messageOf('nextStepTime', {
          nextStepDate: '2026-11-20',
          nextStepTime: time,
        }),
      ).toBe('Enter a full, valid time, or clear it.');
    },
  );

  it.each(['00:00', '23:59', '14:30'])('accepts the time %s', (time) => {
    expect(
      messageOf('nextStepTime', {
        nextStepDate: '2026-11-20',
        nextStepTime: time,
      }),
    ).toBeUndefined();
  });

  it('accepts both the date and the time empty', () => {
    expect(
      applicationFormSchema.safeParse({
        ...VALID,
        nextStepDate: '',
        nextStepTime: '',
      }).success,
    ).toBe(true);
  });

  it('reports the date error together with an empty company', () => {
    const result = applicationFormSchema.safeParse({
      ...VALID,
      company: '',
      nextStepDate: '2026-02-31',
    });

    expect(result.success).toBe(false);
    const messages = result.success
      ? []
      : result.error.issues.map((issue) => [issue.path[0], issue.message]);
    expect(messages).toEqual([
      ['company', 'Enter the company name.'],
      ['nextStepDate', 'Enter a full, valid date.'],
    ]);
  });
});

describe('applicationFormSchema: link tricks that browsers read differently', () => {
  it.each([
    ['extra slashes before the user name', 'https:///linkedin.com@evil.com'],
    ['a backslash for the first slash', 'https://\\/linkedin.com@evil.com'],
    ['extra slashes before the host', 'https:///evil.com'],
    ['a backslash before the host', 'https://\\evil.com'],
    [
      'a backslash before the path, in the host part',
      'https://evil.com\\.linkedin.com',
    ],
    [
      'a backslash before the user name mark',
      'https://linkedin.com\\@evil.com',
    ],
    ['a backslash at the end of the host part', 'https://evil.com\\'],
  ])('rejects a link with %s', (_label, value) => {
    expect(messageFor('vacancyUrl', value)).toBe(
      'Enter a full link that starts with https://',
    );
  });

  it.each([
    ['a backslash in the path', 'https://evil.com/a\\b'],
    ['a backslash in the query', 'https://evil.com/path?x=a\\b'],
    [
      'an @ after the path has started',
      'https://jobs.example.com/people/@jane',
    ],
  ])('accepts a link with %s, as the API does', (_label, value) => {
    expect(messageFor('vacancyUrl', value)).toBeUndefined();
  });
});
