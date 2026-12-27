import { describe, expect, it } from 'vitest';
import { getReturnTarget, toReturnTarget } from './return-path';

const BOARD = { pathname: '/', search: '', hash: '' };

describe('getReturnTarget', () => {
  it.each([
    ['no state', undefined],
    ['null state', null],
    ['a string state', 'x'],
    ['an empty object', {}],
    ['a from that is not an object', { from: 'x' }],
    ['a pathname that is not a string', { from: { pathname: 42 } }],
  ])('returns the board for %s', (_name, state) => {
    expect(getReturnTarget(state)).toEqual(BOARD);
  });

  it('returns the pathname, search and hash of the page the user was on', () => {
    expect(
      getReturnTarget({
        from: {
          pathname: '/applications/42',
          search: '?tab=notes',
          hash: '#history',
        },
      }),
    ).toEqual({
      pathname: '/applications/42',
      search: '?tab=notes',
      hash: '#history',
    });
  });

  it('drops the other router state fields, such as state and key', () => {
    const result = getReturnTarget({
      from: {
        pathname: '/contacts',
        search: '',
        hash: '',
        state: { secret: 'value' },
        key: 'abc123',
      },
    });

    expect(result).toEqual({ pathname: '/contacts', search: '', hash: '' });
    expect(Object.keys(result).sort()).toEqual(['hash', 'pathname', 'search']);
  });

  it('defaults a missing search and hash to empty strings', () => {
    expect(getReturnTarget({ from: { pathname: '/contacts' } })).toEqual({
      pathname: '/contacts',
      search: '',
      hash: '',
    });
  });

  it.each([
    ['a protocol-relative path', '//evil.example'],
    ['a backslash path', '/\\evil.example'],
    ['a backslash inside the path', '/a\\b'],
    ['a path without a leading slash', 'evil.example'],
    ['an absolute URL', 'https://evil.example/x'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a tab after the slash', '/\t/evil.example'],
    ['a newline after the slash', '/\n//evil.example'],
    ['a pathname with a query', '/contacts?x=1'],
  ])('returns the board for %s', (_name, pathname) => {
    expect(getReturnTarget({ from: { pathname } })).toEqual(BOARD);
  });

  it('returns the board for a search without a leading question mark', () => {
    expect(
      getReturnTarget({ from: { pathname: '/contacts', search: 'x=1' } }),
    ).toEqual(BOARD);
  });

  it('returns the board for a hash without a leading number sign', () => {
    expect(
      getReturnTarget({ from: { pathname: '/contacts', hash: 'top' } }),
    ).toEqual(BOARD);
  });

  it.each([
    ['/login', '/login'],
    ['/login/', '/login/'],
    ['/LOGIN', '/LOGIN'],
    ['/login with a query in the pathname', '/login?next=1'],
  ])('never returns to sign-in: %s', (_name, pathname) => {
    expect(getReturnTarget({ from: { pathname } })).toEqual(BOARD);
  });

  it('returns /login with a query as the board', () => {
    expect(
      getReturnTarget({ from: { pathname: '/login', search: '?next=1' } }),
    ).toEqual(BOARD);
  });

  it.each(['/', '/contacts'])('accepts the in-app path %s', (pathname) => {
    expect(getReturnTarget({ from: { pathname } })).toEqual({
      pathname,
      search: '',
      hash: '',
    });
  });
});

describe('toReturnTarget', () => {
  it('leaves the search text out of the contacts page, and keeps the selected contact', () => {
    expect(
      toReturnTarget({
        pathname: '/contacts',
        search: '?q=mia&contact=abc',
        hash: '',
      }),
    ).toEqual({ pathname: '/contacts', search: '?contact=abc', hash: '' });
  });

  it('leaves the search text out of the board and keeps the other parameters and the hash', () => {
    expect(
      toReturnTarget({
        pathname: '/',
        search: '?q=Lumo&filter=soon',
        hash: '#top',
      }),
    ).toEqual({ pathname: '/', search: '?filter=soon', hash: '#top' });
  });
});
