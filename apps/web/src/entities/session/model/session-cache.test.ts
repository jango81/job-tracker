import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readUserStorage, writeUserStorage } from '@/shared/lib';
import { clearOtherUserData } from './session-cache';

// A namespace of the values a tab keeps for one user, as the mobile search does for its searches.
const NAMESPACE = 'notes';
const USER_ID = '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f';

afterEach(() => {
  // The mocks go first: a blocked storage cannot be cleared.
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('clearOtherUserData', () => {
  it('removes the values this tab kept for every user, so the next user sees none', () => {
    writeUserStorage(NAMESPACE, USER_ID, '["lumo"]');
    writeUserStorage(NAMESPACE, 'other-user', '["acme"]');

    clearOtherUserData(new QueryClient());

    expect(readUserStorage(NAMESPACE, USER_ID)).toBeNull();
    expect(readUserStorage(NAMESPACE, 'other-user')).toBeNull();
  });

  it('removes them when a sign-in keeps its running mutation', () => {
    writeUserStorage(NAMESPACE, USER_ID, '["lumo"]');

    clearOtherUserData(new QueryClient(), { keepRunningSignIn: true });

    expect(readUserStorage(NAMESPACE, USER_ID)).toBeNull();
  });

  it('does not throw when the browser blocks storage', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(() => {
      clearOtherUserData(new QueryClient());
    }).not.toThrow();
  });
});
