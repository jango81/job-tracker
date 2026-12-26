import { describe, expect, it } from 'vitest';
import { toCreateContactBody } from './contact-form-values';
import type { ContactFormValues } from './contact-form.schema';

const EMPTY: ContactFormValues = {
  name: 'Jane Recruiter',
  email: '',
  phone: '',
  profileUrl: '',
  note: '',
};

describe('toCreateContactBody', () => {
  it('sends a blank optional field as null, so only the name is a value', () => {
    expect(toCreateContactBody(EMPTY)).toEqual({
      name: 'Jane Recruiter',
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });
  });

  it('sends the filled fields as they were parsed', () => {
    expect(
      toCreateContactBody({
        name: 'Jane Recruiter',
        email: 'jane@example.com',
        phone: '+358 40 123',
        profileUrl: 'https://example.com/jane',
        note: 'Line one\n\tLine two',
      }),
    ).toEqual({
      name: 'Jane Recruiter',
      email: 'jane@example.com',
      phone: '+358 40 123',
      profileUrl: 'https://example.com/jane',
      note: 'Line one\n\tLine two',
    });
  });

  it('sends a note of blanks as null, and any other note as typed', () => {
    expect(toCreateContactBody({ ...EMPTY, note: '  \n ' }).note).toBeNull();
    expect(toCreateContactBody({ ...EMPTY, note: '  kept  ' }).note).toBe(
      '  kept  ',
    );
  });
});
