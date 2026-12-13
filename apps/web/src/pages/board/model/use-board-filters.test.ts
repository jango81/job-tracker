import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  readBoardFilters,
  readSearchQuery,
  useBoardFilters,
  writeBoardFilters,
} from './use-board-filters';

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

  it('writes the search text exactly as typed, spaces included', () => {
    const search = writeBoardFilters('', { query: '  lumo health ' });

    expect(readSearchQuery(search)).toBe('  lumo health ');
  });

  it('removes the search parameter for a blank query and keeps the filter', () => {
    expect(writeBoardFilters('?q=lumo&filter=soon', { query: '' })).toBe(
      '?filter=soon',
    );
  });

  it('leaves a key that is not in the patch as it is', () => {
    expect(
      writeBoardFilters('?q=lumo&filter=soon', { filter: 'overdue' }),
    ).toBe('?q=lumo&filter=overdue');
  });
});

describe('readSearchQuery', () => {
  it('reads the search text as written, and nothing when it is absent', () => {
    expect(readSearchQuery('?q=Lumo%20Health')).toBe('Lumo Health');
    expect(readSearchQuery('?filter=soon')).toBe('');
  });
});

describe('useBoardFilters', () => {
  function renderFilters(initialEntry: string) {
    return renderHook(
      () => ({
        filters: useBoardFilters(),
        location: useLocation(),
        navigate: useNavigate(),
      }),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(
            MemoryRouter,
            { initialEntries: [initialEntry] },
            children,
          ),
      },
    );
  }

  it('keeps the search text and the chip when both change in one event', () => {
    const { result } = renderFilters('/');

    act(() => {
      result.current.filters.setQuery('lumo');
      result.current.filters.setFilter('soon');
    });

    expect(result.current.filters.query).toBe('lumo');
    expect(result.current.filters.filter).toBe('soon');
    expect(result.current.location.search).toBe('?q=lumo&filter=soon');
  });

  it('keeps the last of several search texts set in one event', () => {
    const { result } = renderFilters('/');

    act(() => {
      result.current.filters.setQuery('l');
      result.current.filters.setQuery('lu');
      result.current.filters.setQuery('lum');
    });

    expect(result.current.filters.query).toBe('lum');
    expect(result.current.location.search).toBe('?q=lum');
  });

  it('clears the search text and the chip together', () => {
    const { result } = renderFilters('/?q=lumo&filter=soon&page=2');

    act(() => {
      result.current.filters.clearFilters();
    });

    expect(result.current.filters.query).toBe('');
    expect(result.current.filters.filter).toBe('all');
    expect(result.current.location.search).toBe('?page=2');
  });

  it('reads the search text and the chip again after a navigation that is a push', () => {
    const { result } = renderFilters('/?q=lumo');

    act(() => {
      result.current.navigate('/?filter=overdue');
    });

    expect(result.current.filters.query).toBe('');
    expect(result.current.filters.filter).toBe('overdue');
  });
});
