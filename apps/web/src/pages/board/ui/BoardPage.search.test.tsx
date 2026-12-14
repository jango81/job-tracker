import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

// Acme is overdue, Lumo is due in two days, Nimbus is later, and Birchway is rejected.
function searchBoard() {
  return buildBoard({
    applied: [
      buildBoardCard({
        company: 'Acme Corp',
        role: 'Backend Developer',
        nextStepAt: localDay(-1).toISOString(),
      }),
    ],
    screening: [
      buildBoardCard({
        company: 'Lumo Health',
        role: 'Software Engineer',
        nextStepAt: localDay(2).toISOString(),
      }),
    ],
    interview: [
      buildBoardCard({
        company: 'Nimbus Labs',
        role: 'Data Analyst',
        nextStepAt: localDay(10).toISOString(),
      }),
    ],
    rejected: [
      buildBoardCard({
        company: 'Birchway Retail',
        role: 'Web Developer',
        nextStepAt: localDay(-3).toISOString(),
      }),
    ],
  });
}

function user(fast = false) {
  // `delay: null` types without pauses between keys, the way a quick typist does.
  return userEvent.setup({ delay: fast ? null : 0 });
}

async function findSearch() {
  return screen.findByRole('searchbox', { name: 'Search applications' });
}

// The search text in the URL, as the router holds it.
function queryInUrl(search: string): string | null {
  return new URLSearchParams(search).get('q');
}

describe('BoardPage search', () => {
  beforeEach(() => {
    installDesktopLayout();
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('finds applications by company name', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'lumo');

    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    expect(screen.queryByText('Nimbus Labs')).not.toBeInTheDocument();
  });

  it('finds applications by role', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'analyst');

    expect(screen.getByText('Nimbus Labs')).toBeInTheDocument();
    expect(screen.queryByText('Lumo Health')).not.toBeInTheDocument();
  });

  it('ignores case', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'LUMO HEALTH');

    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('trims the text before matching and shows it as typed', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);
    const field = await findSearch();

    await user().type(field, '  lumo  ');

    expect(field).toHaveValue('  lumo  ');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('shows every application for whitespace only', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), '   ');

    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.getByText('Nimbus Labs')).toBeInTheDocument();
    expect(screen.getByText('Birchway Retail')).toBeInTheDocument();
    expect(screen.queryByText(/No applications match/)).not.toBeInTheDocument();
  });

  it('narrows the chip results further and says so when nothing is left', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().click(
      await screen.findByRole('button', { name: 'Overdue 1 application' }),
    );
    await user().type(await findSearch(), 'lumo');

    expect(
      screen.getByText('No applications match “lumo”'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('keeps the chip counts whatever the search text is', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'lumo');

    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Due in 2 days 1 application' }),
    ).toBeInTheDocument();
  });

  it('keeps the column counts and shows "No matches" in a column with hidden applications', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'lumo');

    const applied = screen.getByRole('region', { name: 'Applied' });
    expect(within(applied).getByText('1')).toHaveTextContent(/^1 application$/);
    expect(within(applied).getByText('No matches')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Screening' })).getByText(
        'Lumo Health',
      ),
    ).toBeInTheDocument();
  });

  it('shows the no-results panel with the text, a hint and Clear filters', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'zzz');

    expect(screen.getByText('No applications match “zzz”')).toBeInTheDocument();
    expect(
      screen.getByText('Check the spelling or clear the filters.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Clear filters' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Stages' }),
    ).not.toBeInTheDocument();
  });

  it('clears the search text and the chip together, then focuses All', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);
    const field = await findSearch();

    await user().click(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    );
    await user().type(field, 'zzz');
    await user().click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(field).toHaveValue('');
    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: 'Stages' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toHaveFocus();
  });

  it('reads the search text from the URL on load', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes, { initialEntries: ['/?q=Lumo'] });

    expect(await findSearch()).toHaveValue('Lumo');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('keeps every typed character in the field, the cards and the URL when typing fast', async () => {
    server.use(boardReturns(searchBoard()));
    const { router } = renderRoutes(routes);
    const field = await findSearch();

    await user(true).type(field, 'Lumo Health Software');

    expect(field).toHaveValue('Lumo Health Software');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(queryInUrl(router.state.location.search)).toBe(
      'Lumo Health Software',
    );
  });

  it('removes the search parameter from the URL when the text is deleted', async () => {
    server.use(boardReturns(searchBoard()));
    const { router } = renderRoutes(routes);
    const field = await findSearch();

    await user().type(field, 'Acme');
    expect(queryInUrl(router.state.location.search)).toBe('Acme');

    await user().type(field, '{Backspace}'.repeat(4));

    expect(field).toHaveValue('');
    expect(router.state.location.search).toBe('');
    expect(new URLSearchParams(router.state.location.search).has('q')).toBe(
      false,
    );
  });

  it('writes the search text with replace, so typing does not grow the history', async () => {
    server.use(boardReturns(searchBoard()));
    const { router } = renderRoutes(routes);

    await user().type(await findSearch(), 'lumo');

    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('announces the number of applications the search shows', async () => {
    server.use(boardReturns(searchBoard()));
    renderRoutes(routes);

    await user().type(await findSearch(), 'lumo');
    expect(screen.getByText('1 application shown')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    await user().type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No applications match')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('keeps the typed text in the field and the cards while the URL update is still pending', async () => {
    server.use(boardReturns(searchBoard()));
    // Navigations after the first wait for `gate`, so the URL lags behind the typing, as it does
    // when a route is slow to answer.
    let gate: Promise<void> | null = null;
    const gatedRoutes = [
      {
        path: '/',
        Component: BoardPage,
        loader: async () => {
          if (gate !== null) await gate;
          return null;
        },
      },
    ];
    const { router } = renderRoutes(gatedRoutes);
    const field = await findSearch();
    let openGate!: () => void;
    gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });

    await user(true).type(field, 'lumo');

    expect(field).toHaveValue('lumo');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(queryInUrl(router.state.location.search)).toBeNull();

    openGate();

    await waitFor(() => {
      expect(queryInUrl(router.state.location.search)).toBe('lumo');
    });
    expect(field).toHaveValue('lumo');
  });
});

describe('BoardPage announcement before the board has data', () => {
  beforeEach(() => {
    installDesktopLayout();
  });

  // The first load answers only when `release` is called, so the loading state stays on screen.
  function holdBoard() {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await released;
        return HttpResponse.json(searchBoard());
      }),
    );
    return release;
  }

  it.each(['/?q=lumo', '/?filter=overdue'])(
    'says nothing while the board loads, with %s in the URL',
    async (path) => {
      const release = holdBoard();
      renderRoutes(routes, { initialEntries: [path] });

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Loading your board…',
      );
      expect(
        screen.queryByText(/No applications match/),
      ).not.toBeInTheDocument();

      release();
      expect(await screen.findByText('Lumo Health')).toBeInTheDocument();
    },
  );

  it.each(['/?q=lumo', '/?filter=overdue'])(
    'says nothing when the board fails to load, with %s in the URL',
    async (path) => {
      server.use(
        http.get(BOARD_URL, () =>
          problemResponse(500, 'internal-error', BOARD_URL),
        ),
      );
      renderRoutes(routes, { initialEntries: [path] });

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(
        screen.queryByText(/No applications match/),
      ).not.toBeInTheDocument();
    },
  );
});
