import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { buildAccessToken } from '../../../../test/access-token';
import { guardedRoutesWith } from '../../../../test/guarded-routes';
import {
  buildUser,
  meReturns,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

// The real app shell with the board as its page, so the menu card and the board chips are both
// on screen, as they are in the app.
const routes = guardedRoutesWith(BoardPage);
const ACCESS_TOKEN = buildAccessToken('access-token');
const USER = buildUser();

// A fixed instant. Dates are local noon `days` calendar days from its local day.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number, from: Date = NOW): string {
  return new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate() + days,
    12,
  ).toISOString();
}

// Overdue: one (yesterday). Due in two days or less: two (today and +2). Later: one. Rejected
// overdue: one, which counts nowhere.
function tallyBoard() {
  return buildBoard({
    applied: [
      buildBoardCard({ nextStepAt: localDay(-1) }),
      buildBoardCard({ nextStepAt: localDay(0) }),
    ],
    screening: [buildBoardCard({ nextStepAt: localDay(2) })],
    interview: [buildBoardCard({ nextStepAt: localDay(10) })],
    rejected: [buildBoardCard({ nextStepAt: localDay(-3) })],
  });
}

/** Opens the mobile menu and returns its dialog. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open menu' }));
  return screen.findByRole('dialog', { name: 'Menu' });
}

describe('the menu card and the board chips', () => {
  beforeEach(() => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('show the same overdue and due-soon numbers for one board, rejected overdue cards included', async () => {
    const user = userEvent.setup();
    server.use(
      refreshSucceeds(ACCESS_TOKEN),
      meReturns(USER),
      boardReturns(tallyBoard()),
    );
    renderRoutes(routes);

    // The chips first: the open menu hides the page from the role queries.
    expect(
      await screen.findByRole('button', { name: 'Overdue 1 application' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('button', { name: 'Due in 2 days 2 applications' }),
    ).toHaveAttribute('aria-pressed', 'false');

    const dialog = await openMenu(user);
    const card = within(dialog).getByRole('region', { name: 'This week' });
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).getByText('2 due soon')).toBeInTheDocument();
  });

  it('keep the numbers of the board load on the next day, without a new load', async () => {
    const user = userEvent.setup();
    const board = tallyBoard();
    let boardRequests = 0;
    server.use(
      refreshSucceeds(ACCESS_TOKEN),
      meReturns(USER),
      boardReturns(board, () => {
        boardRequests += 1;
      }),
    );
    renderRoutes(routes, {
      seed: (queryClient) => {
        // The cached board stays fresh, so the clock is the only thing that changes below.
        queryClient.setDefaultOptions({
          queries: { retry: false, staleTime: Infinity },
        });
        queryClient.setQueryData(['board'], board);
      },
    });
    expect(
      await screen.findByRole('button', { name: 'Overdue 1 application' }),
    ).toBeInTheDocument();

    // The next day, the card that was due today is overdue and the +2 card is due tomorrow; the
    // numbers stay those of the load, because the labels use the time of the load.
    vi.setSystemTime(new Date(localDay(1)));
    await user.click(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    );

    expect(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('button', { name: 'Due in 2 days 2 applications' }),
    ).toHaveAttribute('aria-pressed', 'false');
    const dialog = await openMenu(user);
    const card = within(dialog).getByRole('region', { name: 'This week' });
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).getByText('2 due soon')).toBeInTheDocument();
    expect(boardRequests).toBe(0);
  });
});
