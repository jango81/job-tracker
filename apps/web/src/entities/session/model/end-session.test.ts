import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildUser } from '../../../../test/msw/handlers/auth';
import { getAccessToken, setAccessToken } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import { useMe } from '../api/use-me';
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

  it('removes every other cached query, so the next user sees no earlier data', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['board'], { columns: [] });
    queryClient.setQueryData(['application', 'app-1'], { company: 'Acme' });

    endSession(queryClient);

    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(queryClient.getQueryData(['application', 'app-1'])).toBeUndefined();
  });

  it('removes every cached mutation', async () => {
    const queryClient = new QueryClient();
    const mutation = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.resolve('saved') });
    await mutation.execute(undefined);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);

    endSession(queryClient);

    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('records the session as anonymous', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionKeys.me(), buildUser());

    endSession(queryClient);

    expect(queryClient.getQueryData(sessionKeys.me())).toBeNull();
  });

  it('turns a mounted useMe anonymous without navigation or a re-render trigger', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(sessionKeys.me(), buildUser());
    function wrapper({ children }: { children: ReactNode }) {
      return createElement(
        QueryClientProvider,
        { client: queryClient },
        children,
      );
    }
    const { result } = renderHook(() => useMe(), { wrapper });
    expect(result.current.status).toBe('authenticated');

    act(() => {
      endSession(queryClient);
    });

    await waitFor(() => {
      expect(result.current.status).toBe('anonymous');
    });
  });
});
