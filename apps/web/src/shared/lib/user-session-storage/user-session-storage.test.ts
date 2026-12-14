import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearUserStorage,
  readUserStorage,
  removeUserStorage,
  USER_STORAGE_PREFIX,
  userStoragePrefix,
  writeUserStorage,
} from './user-session-storage';

const NAMESPACE = 'notes';

afterEach(() => {
  // The mocks go first: a blocked storage cannot be cleared.
  vi.restoreAllMocks();
  sessionStorage.clear();
});

/** Makes `window.sessionStorage` throw, as a browser does when storage is blocked. */
function blockStorage() {
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
}

describe('readUserStorage and writeUserStorage', () => {
  it('returns the value written for the same user and namespace', () => {
    writeUserStorage(NAMESPACE, 'user-a', 'first');

    expect(readUserStorage(NAMESPACE, 'user-a')).toBe('first');
  });

  it('keeps each user and each namespace apart', () => {
    writeUserStorage(NAMESPACE, 'user-a', 'a');
    writeUserStorage('other', 'user-a', 'b');

    expect(readUserStorage(NAMESPACE, 'user-b')).toBeNull();
    expect(readUserStorage('other', 'user-a')).toBe('b');
  });

  it('reads null when nothing was written', () => {
    expect(readUserStorage(NAMESPACE, 'user-a')).toBeNull();
  });

  it('reads null and does not throw when storage is blocked', () => {
    blockStorage();

    expect(readUserStorage(NAMESPACE, 'user-a')).toBeNull();
  });

  it('does not throw when storage is blocked on write', () => {
    blockStorage();

    expect(() => {
      writeUserStorage(NAMESPACE, 'user-a', 'value');
    }).not.toThrow();
  });
});

describe('removeUserStorage', () => {
  it('removes the value of one user and keeps the others', () => {
    writeUserStorage(NAMESPACE, 'user-a', 'a');
    writeUserStorage(NAMESPACE, 'user-b', 'b');

    removeUserStorage(NAMESPACE, 'user-a');

    expect(readUserStorage(NAMESPACE, 'user-a')).toBeNull();
    expect(readUserStorage(NAMESPACE, 'user-b')).toBe('b');
  });

  it('does not throw when storage is blocked', () => {
    blockStorage();

    expect(() => {
      removeUserStorage(NAMESPACE, 'user-a');
    }).not.toThrow();
  });
});

describe('clearUserStorage', () => {
  it('removes every value of every user and namespace, and keeps other keys', () => {
    writeUserStorage(NAMESPACE, 'user-a', 'a');
    writeUserStorage('other', 'user-b', 'b');
    sessionStorage.setItem('unrelated', 'kept');

    clearUserStorage();

    expect(readUserStorage(NAMESPACE, 'user-a')).toBeNull();
    expect(readUserStorage('other', 'user-b')).toBeNull();
    expect(sessionStorage.getItem('unrelated')).toBe('kept');
  });

  it('removes only keys with the prefix of this module', () => {
    sessionStorage.setItem(`${USER_STORAGE_PREFIX}x`, '1');
    sessionStorage.setItem('job-tracker.user', 'no dot, not ours');

    clearUserStorage();

    expect(sessionStorage.getItem(`${USER_STORAGE_PREFIX}x`)).toBeNull();
    expect(sessionStorage.getItem('job-tracker.user')).toBe('no dot, not ours');
  });

  it('does not throw when storage is blocked', () => {
    blockStorage();

    expect(() => {
      clearUserStorage();
    }).not.toThrow();
  });
});

describe('userStoragePrefix', () => {
  it('starts with the prefix of every key of this module', () => {
    expect(userStoragePrefix(NAMESPACE).startsWith(USER_STORAGE_PREFIX)).toBe(
      true,
    );
  });
});
