import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { getAccessToken, setAccessToken } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import { endSession } from './end-session';

afterEach(() => {
  setAccessToken(null);
});

describe('endSession', () => {
  it('clears the access token from memory', () => {
    setAccessToken('token-in-memory');

    endSession(new QueryClient());

    expect(getAccessToken()).toBeNull();
  });

  it('removes every cached query, so the next user sees no earlier data', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['board'], { columns: [] });
    queryClient.setQueryData(['application', 'app-1'], { company: 'Acme' });

    endSession(queryClient);

    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(queryClient.getQueryData(['application', 'app-1'])).toBeUndefined();
  });

  it('records the session as anonymous', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionKeys.me(), {
      email: 'jane.doe@example.com',
    });

    endSession(queryClient);

    expect(queryClient.getQueryData(sessionKeys.me())).toBeNull();
  });
});
