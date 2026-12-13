import { describe, expect, it } from 'vitest';
import { NAV_ITEMS, type NavItem } from '../config/nav-items';
import { navCurrent } from './current-nav';

function navItem(id: string): NavItem {
  const item = NAV_ITEMS.find((candidate) => candidate.id === id);
  if (!item) {
    throw new Error(`no nav item named ${id}`);
  }
  return item;
}

const board = navItem('board');
const contacts = navItem('contacts');

describe('navCurrent', () => {
  it.each([
    ['/', 'page'],
    ['/contacts', undefined],
  ])('marks the Board item on %s as %s', (pathname, expected) => {
    expect(navCurrent(board, pathname)).toBe(expected);
  });

  it.each([
    ['/contacts', 'page'],
    ['/', undefined],
  ])('marks the Contacts item on %s as %s', (pathname, expected) => {
    expect(navCurrent(contacts, pathname)).toBe(expected);
  });

  it.each(['/applications/abc', '/applications/new', '/applications/abc/edit'])(
    'keeps the Board item in the section on %s',
    (pathname) => {
      expect(navCurrent(board, pathname)).toBe('true');
    },
  );

  it('does not mark a path that only shares the prefix text', () => {
    expect(navCurrent(board, '/applications')).toBeUndefined();
    expect(navCurrent(board, '/applicationsx/abc')).toBeUndefined();
  });
});
