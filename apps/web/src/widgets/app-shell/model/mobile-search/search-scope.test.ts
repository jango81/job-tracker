import { describe, expect, it } from 'vitest';
import { countSearchScopes } from './search-scope';

describe('countSearchScopes', () => {
  it('sums the two parts for All', () => {
    expect(countSearchScopes({ applications: 2, contacts: 3 })).toEqual({
      all: 5,
      applications: 2,
      contacts: 3,
    });
  });

  it('leaves All without a number while either part is unknown', () => {
    expect(countSearchScopes({ applications: 2 }).all).toBeUndefined();
    expect(countSearchScopes({ contacts: 2 }).all).toBeUndefined();
    expect(countSearchScopes({ applications: 2 }).applications).toBe(2);
  });

  it('shows no number for any option when nothing is counted', () => {
    expect(countSearchScopes({})).toEqual({
      all: undefined,
      applications: undefined,
      contacts: undefined,
    });
  });
});
