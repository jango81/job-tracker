import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { buildAccessToken } from '../../../../test/access-token';
import {
  refreshSucceeds,
  unauthenticatedResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { ContractError, endTokenSession } from '@/shared/api';
import { useBoard } from './use-board';

function renderUseBoard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, ...renderHook(() => useBoard(), { wrapper }) };
}

describe('useBoard', () => {
  it('returns the board with its six columns and cards', async () => {
    const card = buildBoardCard({
      company: 'Lumo Health',
      role: 'Frontend Engineer',
      nextStepAt: '2026-11-20T13:00:00.000Z',
      nextStepLabel: 'Technical interview',
      contactCount: 2,
    });
    const board = buildBoard({ applied: [card] });
    server.use(boardReturns(board));

    const { result } = renderUseBoard();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(board);
  });

  it('keeps the logo of a card, and reads a missing or unsafe logo as none', async () => {
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    // An older API version does not send `logoUrl` at all.
    const { logoUrl: _notSent, ...legacyCard } = buildBoardCard();
    const cards = [
      buildBoardCard({ logoUrl }),
      legacyCard,
      buildBoardCard({ logoUrl: 'javascript:alert(1)' }),
    ];
    server.use(
      http.get(BOARD_URL, () =>
        HttpResponse.json({ columns: [{ status: 'applied', cards }] }),
      ),
    );

    const { result } = renderUseBoard();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    const applied = result.current.data?.columns.find(
      (column) => column.status === 'applied',
    );
    expect(applied?.cards.map((card) => card.logoUrl)).toEqual([
      logoUrl,
      null,
      null,
    ]);
  });

  it('fails with a ContractError when a column has a status the client does not know', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        HttpResponse.json({
          columns: [{ status: 'archived', cards: [] }],
        }),
      ),
    );

    const { result } = renderUseBoard();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ContractError);
    expect(result.current.data).toBeUndefined();
  });

  it('does not load the board again when it re-renders after the session ended', async () => {
    server.use(boardReturns(buildBoard()));
    const { queryClient, result, rerender } = renderUseBoard();
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    // What `endSession` does while the page is still mounted.
    endTokenSession();
    queryClient.removeQueries({ queryKey: ['board'] });
    rerender();

    expect(result.current.fetchStatus).toBe('idle');
    expect(queryClient.getQueryData(['board'])).toBeUndefined();
  });

  it('loads the board through a refresh when no token is in memory', async () => {
    const token = buildAccessToken('refreshed-token');
    const board = buildBoard({ applied: [buildBoardCard()] });
    server.use(
      refreshSucceeds(token),
      http.get(BOARD_URL, ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${token}`
          ? HttpResponse.json(board)
          : unauthenticatedResponse(BOARD_URL),
      ),
    );

    const { result } = renderUseBoard();

    await waitFor(() => {
      expect(result.current.data).toEqual(board);
    });
  });
});
