import { describe, expect, it } from 'vitest';
import { buildContactListItem } from '../../../../test/msw/handlers/contacts';
import { sortContacts } from './sort-contacts';

const ID_A = '50000000-0000-4000-8000-00000000000a';
const ID_B = '50000000-0000-4000-8000-00000000000b';
const ID_C = '50000000-0000-4000-8000-00000000000c';

describe('sortContacts', () => {
  it('orders the contacts by name, ignoring case and comparing numbers by value', () => {
    const items = [
      buildContactListItem({ name: 'bob' }),
      buildContactListItem({ name: 'Anna 10' }),
      buildContactListItem({ name: 'Carl' }),
      buildContactListItem({ name: 'anna 2' }),
    ];

    expect(sortContacts(items).map((item) => item.name)).toEqual([
      'anna 2',
      'Anna 10',
      'bob',
      'Carl',
    ]);
  });

  it('breaks a tie between two equal names by id', () => {
    const items = [
      buildContactListItem({ id: ID_B, name: 'Sara Koski' }),
      buildContactListItem({ id: ID_A, name: 'Sara Koski' }),
    ];

    expect(sortContacts(items).map((item) => item.id)).toEqual([ID_A, ID_B]);
  });

  it('gives the same order for any input order', () => {
    const items = [
      buildContactListItem({ id: ID_C, name: 'Mia' }),
      buildContactListItem({ id: ID_A, name: 'Mia' }),
      buildContactListItem({ id: ID_B, name: 'Aleksi' }),
    ];

    expect(sortContacts(items).map((item) => item.id)).toEqual([
      ID_B,
      ID_A,
      ID_C,
    ]);
    expect(sortContacts([...items].reverse()).map((item) => item.id)).toEqual([
      ID_B,
      ID_A,
      ID_C,
    ]);
  });

  it('does not change the list it was given', () => {
    const items = [
      buildContactListItem({ name: 'Zed' }),
      buildContactListItem({ name: 'Ada' }),
    ];

    sortContacts(items);

    expect(items.map((item) => item.name)).toEqual(['Zed', 'Ada']);
  });
});
