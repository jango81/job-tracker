import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { ThisWeekCard } from '@/widgets/app-shell';
import { BoardPage } from './BoardPage';

// The menu card and the board chips on one screen, so the test sees both at once.
function BoardWithMenuCard() {
  return (
    <>
      <ThisWeekCard />
      <BoardPage />
    </>
  );
}
const routes = [{ path: '/', Component: BoardWithMenuCard }];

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
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({ nextStepAt: localDay(-1) }),
            buildBoardCard({ nextStepAt: localDay(0) }),
          ],
          screening: [buildBoardCard({ nextStepAt: localDay(2) })],
          interview: [buildBoardCard({ nextStepAt: localDay(10) })],
          rejected: [buildBoardCard({ nextStepAt: localDay(-3) })],
        }),
      ),
    );

    renderRoutes(routes);

    expect(
      await screen.findByRole('button', { name: 'Overdue 1 application' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('button', { name: 'Due in 2 days 2 applications' }),
    ).toHaveAttribute('aria-pressed', 'false');
    const card = screen.getByRole('region', { name: 'This week' });
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).getByText('2 due soon')).toBeInTheDocument();
  });
});
