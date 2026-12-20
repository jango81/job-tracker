import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { installDesktopLayout } from '../../../../test/match-media';
import { problemResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [{ path: '/', Component: BoardPage }];

// A fixed instant. Dates are local noon `days` calendar days from its local day, so the
// expectations hold in every time zone.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number): Date {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + days, 12);
}

// The short date the card shows for an overdue step ("Nov 7").
function shortDate(days: number): string {
  return localDay(days).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

describe('BoardPage', () => {
  beforeEach(() => {
    installDesktopLayout();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts the active applications and leaves out the rejected ones', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [buildBoardCard(), buildBoardCard()],
          interview: [buildBoardCard()],
          rejected: [buildBoardCard()],
        }),
      ),
    );

    renderRoutes(routes);

    expect(
      await screen.findByText('3 active applications'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
  });

  it('uses the singular form for one active application', async () => {
    server.use(boardReturns(buildBoard({ applied: [buildBoardCard()] })));

    renderRoutes(routes);

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
  });

  it('shows the heading and a loading status while the board is on its way', async () => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await released;
        return HttpResponse.json(buildBoard());
      }),
    );

    renderRoutes(routes);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Loading your board…',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/active application/)).not.toBeInTheDocument();

    release();

    expect(await screen.findByText('No applications yet')).toBeInTheDocument();
    expect(screen.queryByText('Loading your board…')).not.toBeInTheDocument();
  });

  it('shows the failed first load with a Try again button when the board fails to load', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    renderRoutes(routes);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not load your board');
    expect(alert).toHaveTextContent('Check your connection and try again.');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/active application/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
  });

  it('keeps the cached board on screen when a background refetch fails', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    const { queryClient } = renderRoutes(routes, {
      seed: (client) => {
        client.setQueryData(
          ['board'],
          buildBoard({
            applied: [buildBoardCard(), buildBoardCard()],
          }),
        );
      },
    });

    await waitFor(() => {
      expect(queryClient.getQueryState(['board'])?.status).toBe('error');
    });
    expect(screen.getByText('2 active applications')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows one column per stage, from Wishlist to Rejected, in the order of the API', async () => {
    server.use(boardReturns(buildBoard({ applied: [buildBoardCard()] })));

    renderRoutes(routes);

    const headings = await screen.findAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'Wishlist',
      'Applied',
      'Screening',
      'Interview',
      'Offer',
      'Rejected',
    ]);
  });

  it('counts the applications of each stage, rejected ones included', async () => {
    server.use(
      boardReturns(
        buildBoard({
          wishlist: [buildBoardCard()],
          applied: [buildBoardCard(), buildBoardCard()],
          rejected: [buildBoardCard()],
        }),
      ),
    );

    renderRoutes(routes);

    const wishlist = await screen.findByRole('region', { name: 'Wishlist' });
    expect(within(wishlist).getByText('1')).toHaveTextContent(
      /^1 application$/,
    );
    expect(
      within(screen.getByRole('region', { name: 'Applied' })).getByText('2'),
    ).toHaveTextContent(/^2 applications$/);
    expect(
      within(screen.getByRole('region', { name: 'Rejected' })).getByText('1'),
    ).toHaveTextContent(/^1 application$/);
  });

  it('puts each card in its own stage, in the order the API sends them', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({ company: 'Acme Corp' }),
            buildBoardCard({ company: 'Lumo Health' }),
          ],
          interview: [buildBoardCard({ company: 'Nimbus Labs' })],
        }),
      ),
    );

    renderRoutes(routes);

    const applied = within(
      await screen.findByRole('region', { name: 'Applied' }),
    ).getAllByRole('listitem');
    expect(applied).toHaveLength(2);
    expect(applied[0]).toHaveTextContent('Acme Corp');
    expect(applied[1]).toHaveTextContent('Lumo Health');
    expect(
      within(screen.getByRole('region', { name: 'Interview' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(1);
    expect(
      within(screen.getByRole('region', { name: 'Wishlist' })).queryAllByRole(
        'listitem',
      ),
    ).toHaveLength(0);
  });

  it('shows the next step of every card relative to the same day', async () => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({ nextStepAt: localDay(-1).toISOString() }),
            buildBoardCard({ nextStepAt: localDay(0).toISOString() }),
            buildBoardCard({ nextStepAt: localDay(1).toISOString() }),
            buildBoardCard({ nextStepAt: null }),
          ],
        }),
      ),
    );

    renderRoutes(routes);

    expect(
      await screen.findByText(`Overdue · ${shortDate(-1)}`),
    ).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Tomorrow')).toBeInTheDocument();
    expect(screen.getByText('No next step')).toBeInTheDocument();
  });

  it('updates the next step labels when an unchanged board is refetched on the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    server.use(
      boardReturns(
        buildBoard({
          applied: [
            buildBoardCard({
              company: 'Acme Corp',
              nextStepAt: localDay(0).toISOString(),
            }),
            buildBoardCard({
              company: 'Lumo Health',
              nextStepAt: localDay(1).toISOString(),
            }),
          ],
        }),
      ),
    );

    const { queryClient } = renderRoutes(routes);

    expect(await screen.findByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Tomorrow')).toBeInTheDocument();

    // The next day, the server sends the same board again.
    vi.setSystemTime(localDay(1));
    await queryClient.invalidateQueries({ queryKey: ['board'] });

    expect(
      await screen.findByText(`Overdue · ${shortDate(0)}`),
    ).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.queryByText('Tomorrow')).not.toBeInTheDocument();
  });
});
