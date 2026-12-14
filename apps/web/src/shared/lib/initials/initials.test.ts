import { describe, expect, it } from 'vitest';

import { getInitials } from './initials';

describe('getInitials', () => {
  it.each([
    ['Lumo Health', 'LH'],
    ['Acme', 'A'],
    ['Bank of America', 'BO'],
    ['lumo health', 'LH'],
    ['  Lumo \t  Health  ', 'LH'],
    ['(Acme) Corp', 'AC'],
    ['Smith & Co', 'SC'],
    ['3M', '3'],
    ['Élan Été', 'ÉÉ'],
    ['🚀 Rocket Labs', 'RL'],
    ['🚀', '🚀'],
    ['   ', ''],
  ])('turns %j into %j', (text, expected) => {
    expect(getInitials(text)).toBe(expected);
  });
});
