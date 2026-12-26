import { describe, expect, it } from 'vitest';
import type { RecruiterContact } from '@/entities/application';
import {
  contactToFormValues,
  toCreateContactBody,
  toUpdateContactBody,
} from './contact-form-values';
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

describe('toUpdateContactBody', () => {
  const SAVED: RecruiterContact = {
    id: '30000000-0000-4000-8000-000000000301',
    name: 'Jane Recruiter',
    email: 'jane@example.com',
    phone: '+358 40 123',
    profileUrl: 'https://example.com/jane',
    note: 'Prefers mornings.',
    createdAt: '2026-11-07T10:00:00.000Z',
    updatedAt: '2026-11-07T10:00:00.000Z',
  };

  it('sends only the fields whose normalised value differs from the contact', () => {
    expect(
      toUpdateContactBody(
        {
          ...contactToFormValues(SAVED),
          name: '  Jane Roe  ',
          note: 'Calls after noon.',
        },
        SAVED,
      ),
    ).toEqual({ name: 'Jane Roe', note: 'Calls after noon.' });
  });

  it('sends null for a saved field that the form cleared, so the API clears it', () => {
    expect(
      toUpdateContactBody(
        { ...contactToFormValues(SAVED), email: '  ', note: '   ' },
        SAVED,
      ),
    ).toEqual({ email: null, note: null });
  });

  it('sends nothing when the form shows the values it opened with', () => {
    expect(toUpdateContactBody(contactToFormValues(SAVED), SAVED)).toEqual({});
    expect(
      toUpdateContactBody(
        { ...contactToFormValues(SAVED), name: ' Jane Recruiter ' },
        SAVED,
      ),
    ).toEqual({});
  });

  it('never sends a null name', () => {
    expect(
      toUpdateContactBody(
        { ...contactToFormValues(SAVED), name: 'Jane' },
        SAVED,
      ),
    ).toEqual({ name: 'Jane' });
  });
});

describe('contactToFormValues', () => {
  it('shows a saved null as a blank field', () => {
    expect(
      contactToFormValues({
        id: '30000000-0000-4000-8000-000000000302',
        name: 'Jane',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
        createdAt: '2026-11-07T10:00:00.000Z',
        updatedAt: '2026-11-07T10:00:00.000Z',
      }),
    ).toEqual({ name: 'Jane', email: '', phone: '', profileUrl: '', note: '' });
  });
});
