import { describe, expect, it } from 'vitest';
import { buildContactListItem } from '../../../../test/msw/handlers/contacts';
import {
  countApplications,
  describeSubtitle,
  pickSelectedContact,
} from './contact-list';

const APP_ONE = '40000000-0000-4000-8000-000000000001';
const APP_TWO = '40000000-0000-4000-8000-000000000002';
const ID_A = '50000000-0000-4000-8000-00000000000a';
const ID_B = '50000000-0000-4000-8000-00000000000b';
const ID_C = '50000000-0000-4000-8000-00000000000c';

describe('countApplications', () => {
  it('counts each application once, however many contacts it has', () => {
    const items = [
      buildContactListItem({ application: { id: APP_ONE } }),
      buildContactListItem({ application: { id: APP_ONE } }),
      buildContactListItem({ application: { id: APP_TWO } }),
    ];

    expect(countApplications(items)).toBe(2);
  });

  it('is zero for no contacts', () => {
    expect(countApplications([])).toBe(0);
  });
});

describe('describeSubtitle', () => {
  it.each([
    [1, 1, '1 person across 1 application'],
    [2, 1, '2 people across 1 application'],
    [1, 2, '1 person across 2 applications'],
    [3, 2, '3 people across 2 applications'],
    [0, 0, '0 people across 0 applications'],
  ])('describes %i people across %i applications', (people, apps, text) => {
    expect(describeSubtitle(people, apps)).toBe(text);
  });
});

describe('pickSelectedContact', () => {
  const sorted = [
    buildContactListItem({ id: ID_A, name: 'Aleksi' }),
    buildContactListItem({ id: ID_B, name: 'Mia' }),
  ];

  it('returns the contact named by the id', () => {
    expect(pickSelectedContact(sorted, ID_B, true)?.id).toBe(ID_B);
    expect(pickSelectedContact(sorted, ID_B, false)?.id).toBe(ID_B);
  });

  it('falls back to the first contact when there is no id and the fallback is allowed', () => {
    expect(pickSelectedContact(sorted, null, true)?.id).toBe(ID_A);
  });

  it('falls back to the first contact when the id is unknown and the fallback is allowed', () => {
    expect(pickSelectedContact(sorted, ID_C, true)?.id).toBe(ID_A);
  });

  it('shows nothing when the id is missing or unknown and the fallback is not allowed', () => {
    expect(pickSelectedContact(sorted, null, false)).toBeUndefined();
    expect(pickSelectedContact(sorted, ID_C, false)).toBeUndefined();
  });

  it('shows nothing for an empty list', () => {
    expect(pickSelectedContact([], null, true)).toBeUndefined();
  });
});
