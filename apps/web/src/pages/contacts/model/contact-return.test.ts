import { describe, expect, it } from 'vitest';
import { cameFromList, LIST_ORIGIN_STATE } from './contact-return';

describe('cameFromList', () => {
  it('is true for the state a row link sends', () => {
    expect(cameFromList(LIST_ORIGIN_STATE)).toBe(true);
  });

  it('is false for a location with no state, such as a link from the mobile search', () => {
    expect(cameFromList(null)).toBe(false);
    expect(cameFromList(undefined)).toBe(false);
  });

  it('is false for any other state', () => {
    expect(cameFromList({})).toBe(false);
    expect(cameFromList({ fromList: false })).toBe(false);
    expect(cameFromList({ fromList: 'yes' })).toBe(false);
    expect(cameFromList('fromList')).toBe(false);
  });
});
