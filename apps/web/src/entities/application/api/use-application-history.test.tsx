import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import {
  buildStatusChange,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import { server } from '../../../../test/msw/server';
import { ContractError, endTokenSession } from '@/shared/api';
import { useApplicationHistory } from './use-application-history';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const HISTORY_URL = `/api/v1/applications/${APPLICATION_ID}/history`;

function renderUseApplicationHistory() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return {
    ...renderHook(() => useApplicationHistory(APPLICATION_ID), { wrapper }),
    queryClient,
  };
}

describe('useApplicationHistory', () => {
  it('returns the status changes parsed from the history response', async () => {
    const created = buildStatusChange({
      fromStatus: null,
      toStatus: 'applied',
      changedAt: '2026-11-07T10:15:30.000Z',
    });
    const moved = buildStatusChange({
      fromStatus: 'applied',
      toStatus: 'interview',
      changedAt: '2026-11-09T08:00:00.000Z',
    });
    server.use(historyReturns([created, moved]));

    const { result } = renderUseApplicationHistory();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({ items: [created, moved] });
  });

  it('fails with a ContractError when a change has a status the client does not know', async () => {
    server.use(
      http.get(HISTORY_URL, () =>
        HttpResponse.json({
          items: [{ ...buildStatusChange(), toStatus: 'archived' }],
        }),
      ),
    );

    const { result } = renderUseApplicationHistory();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ContractError);
    expect(result.current.data).toBeUndefined();
  });

  it('does not load again after the session ended, even when the history is invalidated', async () => {
    let requests = 0;
    server.use(
      historyReturns([], () => {
        requests += 1;
      }),
    );
    const { result, queryClient } = renderUseApplicationHistory();
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(requests).toBe(1);

    endTokenSession();
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: ['application', APPLICATION_ID, 'history'],
      });
    });

    expect(requests).toBe(1);
  });
});
