import { describe, expect, it } from 'vitest';
import { CONTACT_LIMITS } from '@/entities/application';
import {
  contactFormSchema,
  type ContactFormValues,
} from './contact-form.schema';

const NAME_ONLY: ContactFormValues = {
  name: 'Jane Recruiter',
  email: '',
  phone: '',
  profileUrl: '',
  note: '',
};

/** The first message of each field that the schema rejects, keyed by field. */
function messagesFor(
  overrides: Partial<ContactFormValues>,
): Partial<Record<keyof ContactFormValues, string>> {
  const result = contactFormSchema.safeParse({ ...NAME_ONLY, ...overrides });
  if (result.success) return {};
  const messages: Partial<Record<keyof ContactFormValues, string>> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof ContactFormValues;
    messages[field] ??= issue.message;
  }
  return messages;
}

describe('contactFormSchema', () => {
  it('accepts a contact with only a name, as every other field is optional', () => {
    expect(contactFormSchema.safeParse(NAME_ONLY).success).toBe(true);
  });

  it('trims the name, the email, the phone and the link before they are checked and sent', () => {
    const result = contactFormSchema.parse({
      name: '  Jane Recruiter  ',
      email: ' jane@example.com ',
      phone: ' +358 40 123 ',
      profileUrl: ' https://example.com/jane ',
      note: '  keep the spaces  ',
    });

    expect(result).toEqual({
      name: 'Jane Recruiter',
      email: 'jane@example.com',
      phone: '+358 40 123',
      profileUrl: 'https://example.com/jane',
      note: '  keep the spaces  ',
    });
  });

  it('requires a name that is not blank', () => {
    expect(messagesFor({ name: '   ' })).toEqual({ name: 'Enter a name.' });
  });

  it('limits the name to 200 code points, so an emoji counts as one', () => {
    expect(messagesFor({ name: '😀'.repeat(CONTACT_LIMITS.nameMax) })).toEqual(
      {},
    );
    expect(
      messagesFor({ name: 'a'.repeat(CONTACT_LIMITS.nameMax + 1) }),
    ).toEqual({
      name: 'Name must be at most 200 characters.',
    });
  });

  it('rejects hidden formatting characters in the name', () => {
    expect(messagesFor({ name: 'Jane\u202ERecruiter' }).name).toMatch(
      /hidden characters/,
    );
  });

  it('accepts a blank email and phone and a blank link, which are left out of the request', () => {
    expect(messagesFor({ email: '', phone: '', profileUrl: '' })).toEqual({});
  });

  it('accepts an email with the shape of an address', () => {
    expect(messagesFor({ email: 'jane.recruiter@example.com' })).toEqual({});
  });

  it('rejects an email without a domain dot, and one with characters an address may not use', () => {
    expect(messagesFor({ email: 'jane@example' }).email).toBe(
      'Enter an email address like name@company.com.',
    );
    expect(messagesFor({ email: 'jane smith@example.com' }).email).toMatch(
      /must not contain/,
    );
    expect(messagesFor({ email: '"jane"@example.com' }).email).toMatch(
      /must not contain/,
    );
  });

  it('limits the email to 254 characters', () => {
    const local = 'a'.repeat(CONTACT_LIMITS.emailMax - '@x.co'.length + 1);
    expect(messagesFor({ email: `${local}@x.co` }).email).toBe(
      'Email must be at most 254 characters.',
    );
  });

  it('accepts a phone with digits, spaces, brackets, dots, hyphens and a leading plus', () => {
    expect(messagesFor({ phone: '+358 40 123-45 67' })).toEqual({});
    expect(messagesFor({ phone: '(040) 123.45' })).toEqual({});
  });

  it('rejects a phone with letters, and one without any digit', () => {
    expect(messagesFor({ phone: 'call me' }).phone).toMatch(
      /Enter a phone number/,
    );
    expect(messagesFor({ phone: '+' }).phone).toMatch(/Enter a phone number/);
  });

  it('limits the phone to 50 characters', () => {
    expect(
      messagesFor({ phone: '1'.repeat(CONTACT_LIMITS.phoneMax + 1) }).phone,
    ).toBe('Phone must be at most 50 characters.');
  });

  it('accepts an https link and rejects a javascript link and a link with a user name', () => {
    expect(
      messagesFor({ profileUrl: 'https://www.linkedin.com/in/jane' }),
    ).toEqual({});
    expect(messagesFor({ profileUrl: 'javascript:alert(1)' }).profileUrl).toBe(
      'Enter a full link that starts with https://',
    );
    expect(
      messagesFor({ profileUrl: 'https://user:secret@example.com' }).profileUrl,
    ).toBe('Remove the user name and password from the link.');
  });

  it('limits the link to 2048 characters', () => {
    const url = `https://example.com/${'a'.repeat(CONTACT_LIMITS.profileUrlMax)}`;
    expect(messagesFor({ profileUrl: url }).profileUrl).toBe(
      'Link must be at most 2048 characters.',
    );
  });

  it('limits the note to 2000 code points and keeps its line breaks and tabs', () => {
    expect(messagesFor({ note: 'first\n\tsecond' })).toEqual({});
    expect(messagesFor({ note: '😀'.repeat(CONTACT_LIMITS.noteMax) })).toEqual(
      {},
    );
    expect(
      messagesFor({ note: 'a'.repeat(CONTACT_LIMITS.noteMax + 1) }).note,
    ).toBe('Note must be at most 2000 characters.');
  });

  it('rejects a control character in the note', () => {
    expect(messagesFor({ note: 'bell\u0007' }).note).toMatch(
      /hidden characters/,
    );
  });
});
