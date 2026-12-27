import { describe, expect, it } from 'vitest';

import type { ContactListItem } from '../api/contact-list.schema';
import { matchesContactQuery } from './match-contact-query';

function contact(
  name: string,
  company: string,
  email: string | null,
): ContactListItem {
  return {
    id: '5f1e2d3c-4b5a-4697-8877-665544332211',
    name,
    email,
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-01T09:00:00.000Z',
    application: {
      id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
      company,
      role: 'Software Engineer',
      status: 'interview',
    },
  };
}

const mia = contact('Mia Laine', 'Lumo Health', 'mia.laine@lumohealth.example');

describe('matchesContactQuery', () => {
  it.each([
    ['a part of the name', 'laine'],
    ['a part of the company of the application', 'lumo'],
    ['a part of the email', 'lumohealth.example'],
  ])('matches %s', (_name, query) => {
    expect(matchesContactQuery(mia, query)).toBe(true);
  });

  it('ignores case', () => {
    expect(matchesContactQuery(mia, 'MIA LAINE')).toBe(true);
  });

  it('trims the text before matching', () => {
    expect(matchesContactQuery(mia, '   laine   ')).toBe(true);
  });

  it.each(['', '   ', '\t'])(
    'matches every contact for blank text %j',
    (query) => {
      expect(matchesContactQuery(mia, query)).toBe(true);
    },
  );

  it('does not match the role of the application, which is not searched', () => {
    expect(matchesContactQuery(mia, 'Software')).toBe(false);
  });

  it('does not match text that is in none of the fields', () => {
    expect(matchesContactQuery(mia, 'nimbus')).toBe(false);
  });

  it('does not fail on a contact without an email', () => {
    const noEmail = contact('Aleksi Niemi', 'Arctic Byte', null);

    expect(matchesContactQuery(noEmail, 'arctic')).toBe(true);
    expect(matchesContactQuery(noEmail, 'example')).toBe(false);
  });
});
