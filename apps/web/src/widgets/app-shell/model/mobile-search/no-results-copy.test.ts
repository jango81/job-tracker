import { describe, expect, it } from 'vitest';
import { describeNoResults } from './no-results-copy';

describe('describeNoResults', () => {
  it('keeps the wording of the All scope, which searches both kinds', () => {
    expect(describeNoResults('all', 'zzz')).toStrictEqual({
      title: 'No results for “zzz”',
      hint: 'Try a company, a role or a contact’s name.',
    });
  });

  it('names applications, and hints at a company or a role, with the Applications scope', () => {
    expect(describeNoResults('applications', 'mia')).toStrictEqual({
      title: 'No applications match “mia”',
      hint: 'Try a company or a role.',
    });
  });

  it('names contacts, and hints at the fields a contact is found by, with the Contacts scope', () => {
    expect(describeNoResults('contacts', 'zzz')).toStrictEqual({
      title: 'No contacts match “zzz”',
      hint: 'Try a contact’s name, company or email.',
    });
  });
});
