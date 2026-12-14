import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { problemResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { ThisWeekCard } from './ThisWeekCard';

const routes = [{ path: '/', Component: ThisWeekCard }];

// A fixed instant. Dates are local noon `days` calendar days from its local day.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number): string {
  return new Date(
    NOW.getFullYear(),
    NOW.getMonth(),
    NOW.getDate() + days,
    12,
  ).toISOString();
}

describe('ThisWeekCard', () => {
  beforeEach(() => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the overdue and due-soon counts, and leaves out rejected applications', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({ nextStepAt: localDay(-1) }),
            buildBoardCard({ nextStepAt: localDay(0) }),
          ],
          screening: [buildBoardCard({ nextStepAt: localDay(2) })],
          interview: [buildBoardCard({ nextStepAt: localDay(3) })],
          rejected: [buildBoardCard({ nextStepAt: localDay(-3) })],
        }),
      ),
    );

    renderRoutes(routes);

    const card = await screen.findByRole('region', { name: 'This week' });
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).getByText('2 due soon')).toBeInTheDocument();
  });

  it('leaves out the pill of a count that is zero', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [buildBoardCard({ nextStepAt: localDay(-2) })],
        }),
      ),
    );

    renderRoutes(routes);

    const card = await screen.findByRole('region', { name: 'This week' });
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).queryByText(/due soon/)).not.toBeInTheDocument();
  });

  it('is hidden when nothing is overdue or due soon', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({ nextStepAt: localDay(4) }),
            buildBoardCard({ nextStepAt: null }),
          ],
          rejected: [buildBoardCard({ nextStepAt: localDay(-5) })],
        }),
      ),
    );

    const { queryClient } = renderRoutes(routes);

    await waitFor(() => {
      expect(queryClient.getQueryState(['board'])?.status).toBe('success');
    });
    expect(
      screen.queryByRole('region', { name: 'This week' }),
    ).not.toBeInTheDocument();
  });

  it('is hidden when the board fails to load', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    const { queryClient } = renderRoutes(routes);

    await waitFor(() => {
      expect(queryClient.getQueryState(['board'])?.status).toBe('error');
    });
    expect(
      screen.queryByRole('region', { name: 'This week' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
