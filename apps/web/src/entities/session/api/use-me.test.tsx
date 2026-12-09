import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../../test/msw/server';
import {
  buildUser,
  ME_URL,
  meReturns,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import {
  ContractError,
  getAccessToken,
  ProblemDetailsError,
  setAccessToken,
} from '@/shared/api';
import { logger } from '@/shared/lib';
import { useMe, type SessionState } from './use-me';

/**
 * The clock the refresh cooldown reads. It moves forward by a minute per test, so a cooldown from
 * one test never blocks the refresh of the next one.
 */
let clockMs = 1_000_000;

beforeEach(() => {
  clockMs += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clockMs);
});

afterEach(() => {
  setAccessToken(null);
});

function renderUseMe() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return renderHook(() => useMe(), { wrapper });
}

/** Narrows the session state to its error branch, or fails the test with the actual status. */
function errorStateOf(
  state: SessionState,
): Extract<SessionState, { status: 'error' }> {
  if (state.status !== 'error') {
    throw new Error(`expected an error state, got ${state.status}`);
  }
  return state;
}

describe('useMe', () => {
  it('is pending while the session loads, then authenticated with the account', async () => {
    server.use(refreshSucceeds('new-token'), meReturns(buildUser()));

    const { result } = renderUseMe();

    expect(result.current.status).toBe('pending');
    await waitFor(() => {
      expect(result.current.status).toBe('authenticated');
    });
    expect(result.current).toMatchObject({
      status: 'authenticated',
      user: { email: 'jane.doe@example.com' },
    });
  });

  it('is anonymous, and never asks for the account, when the refresh is refused', async () => {
    let refreshCalls = 0;
    let meCalls = 0;
    server.use(
      refreshFails(() => {
        refreshCalls += 1;
      }),
      meReturns(buildUser(), () => {
        meCalls += 1;
      }),
    );

    const { result } = renderUseMe();

    await waitFor(() => {
      expect(result.current.status).toBe('anonymous');
    });
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(0);
  });

  it('is anonymous and clears the token when the account is refused after a refresh', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds('new-token', () => {
        refreshCalls += 1;
      }),
      http.get(ME_URL, () => unauthenticatedResponse(ME_URL)),
    );

    const { result } = renderUseMe();

    await waitFor(() => {
      expect(result.current.status).toBe('anonymous');
    });
    expect(getAccessToken()).toBeNull();
    // A 401 from /auth/me is retried once like any protected request: the bootstrap refresh, then
    // one more refresh before the final 401 ends the session.
    expect(refreshCalls).toBe(2);
  });

  it('skips the refresh when a token is already in memory', async () => {
    setAccessToken('token-in-memory');
    let refreshCalls = 0;
    const authorizations: Array<string | null> = [];
    server.use(
      refreshSucceeds('unused-token', () => {
        refreshCalls += 1;
      }),
      meReturns(buildUser(), (request) => {
        authorizations.push(request.headers.get('authorization'));
      }),
    );

    const { result } = renderUseMe();

    await waitFor(() => {
      expect(result.current.status).toBe('authenticated');
    });
    expect(refreshCalls).toBe(0);
    expect(authorizations).toEqual(['Bearer token-in-memory']);
  });

  it('shows an error when the refresh is unavailable, and retry loads the session', async () => {
    let refreshCalls = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        if (refreshCalls === 1) {
          return unavailableResponse(REFRESH_URL);
        }
        return HttpResponse.json({
          accessToken: 'new-token',
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(buildUser()),
    );

    const { result } = renderUseMe();

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    expect(errorStateOf(result.current).error).toBeInstanceOf(
      ProblemDetailsError,
    );
    expect(errorStateOf(result.current).error).toMatchObject({
      problem: { status: 503 },
    });

    // The failed refresh starts a short cooldown; the user's retry comes after it has passed.
    clockMs += 5_001;
    await act(async () => {
      errorStateOf(result.current).retry();
    });

    await waitFor(() => {
      expect(result.current.status).toBe('authenticated');
    });
    expect(refreshCalls).toBe(2);
  });

  it('shows a ContractError when the account response breaks its contract', async () => {
    const errorLog = vi.spyOn(logger, 'error');
    setAccessToken('token-in-memory');
    server.use(
      http.get(ME_URL, () =>
        HttpResponse.json({
          id: 'not-a-uuid',
          email: 'jane.doe@example.com',
          createdAt: '2026-11-07T10:15:30.000Z',
        }),
      ),
    );

    const { result } = renderUseMe();

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    expect(errorStateOf(result.current).error).toBeInstanceOf(ContractError);
    expect(errorLog).toHaveBeenCalledWith(
      'API response does not match its contract',
      expect.objectContaining({ endpoint: 'GET /auth/me' }),
    );
  });

  it('stays in error with the token kept when a retry hits the refresh cooldown, then recovers after it', async () => {
    setAccessToken('old-token');
    let refreshCalls = 0;
    let meAnswers = 0;
    server.use(
      http.get(ME_URL, ({ request }) => {
        meAnswers += 1;
        if (request.headers.get('authorization') === 'Bearer new-token') {
          return HttpResponse.json(buildUser());
        }
        return unauthenticatedResponse(ME_URL);
      }),
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        if (refreshCalls === 1) {
          return unavailableResponse(REFRESH_URL);
        }
        return HttpResponse.json({
          accessToken: 'new-token',
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );

    const { result } = renderUseMe();
    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    expect(getAccessToken()).toBe('old-token');

    // The retry comes during the cooldown: /auth/me answers 401 for the old token, and the failed
    // refresh is not repeated, so the page stays in error. It must not turn anonymous.
    await act(async () => {
      errorStateOf(result.current).retry();
    });
    await waitFor(() => {
      expect(meAnswers).toBe(2);
    });
    await act(async () => {});
    expect(result.current.status).toBe('error');
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBe('old-token');

    clockMs += 5_001;
    await act(async () => {
      errorStateOf(result.current).retry();
    });

    await waitFor(() => {
      expect(result.current.status).toBe('authenticated');
    });
    expect(refreshCalls).toBe(2);
  });
});
