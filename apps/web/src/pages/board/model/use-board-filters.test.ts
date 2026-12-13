import { describe, expect, it } from 'vitest';

import { readBoardFilters, writeBoardFilters } from './use-board-filters';

describe('readBoardFilters', () => {
  it.each([
    ['?filter=overdue', 'overdue'],
    ['?filter=soon', 'soon'],
    ['?filter=bogus', 'all'],
    ['?page=2', 'all'],
    ['', 'all'],
  ] as const)('reads %j as the %s filter', (search, filter) => {
    expect(readBoardFilters(search)).toStrictEqual({ filter });
  });
});

describe('writeBoardFilters', () => {
  it('writes the filter and keeps the other parameters', () => {
    expect(writeBoardFilters('?page=2', { filter: 'overdue' })).toBe(
      '?page=2&filter=overdue',
    );
  });

  it('replaces an earlier filter value', () => {
    expect(
      writeBoardFilters('?filter=overdue&page=2', { filter: 'soon' }),
    ).toBe('?filter=soon&page=2');
  });

  it('removes the parameter for All and keeps the others', () => {
    expect(writeBoardFilters('?filter=overdue&page=2', { filter: 'all' })).toBe(
      '?page=2',
    );
  });

  it('leaves no question mark when nothing is left', () => {
    expect(writeBoardFilters('?filter=soon', { filter: 'all' })).toBe('');
    expect(writeBoardFilters('', { filter: 'all' })).toBe('');
  });
});
