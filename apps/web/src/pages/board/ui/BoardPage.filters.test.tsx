import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { installDesktopLayout } from '../../../../test/match-media';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [{ path: '/', Component: BoardPage }];

// The board with two links to it, so a test can leave the filters by a link.
function BoardWithLinks() {
  return (
    <>
      <Link to="/">Board link</Link>
      <Link to="/?filter=soon">Due soon link</Link>
      <BoardPage />
    </>
  );
}
const linkRoutes = [{ path: '/', Component: BoardWithLinks }];

// A fixed instant. Dates are local noon `days` calendar days from its local day, so the
// expectations hold in every time zone.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number): Date {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + days, 12);
}

// Overdue (applied), due in two days (screening), later (interview) and rejected with an
// overdue date, which must never count: the chips read 4 / 1 / 1.
function mixedBoard() {
  return buildBoard({
    applied: [
      buildBoardCard({
        company: 'Acme Corp',
        nextStepAt: localDay(-1).toISOString(),
      }),
    ],
    screening: [
      buildBoardCard({
        company: 'Lumo Health',
        nextStepAt: localDay(2).toISOString(),
      }),
    ],
    interview: [
      buildBoardCard({
        company: 'Nimbus Labs',
        nextStepAt: localDay(10).toISOString(),
      }),
    ],
    rejected: [
      buildBoardCard({
        company: 'Birchway Retail',
        nextStepAt: localDay(-3).toISOString(),
      }),
    ],
  });
}

async function findChip(name: string) {
  return screen.findByRole('button', { name });
}

describe('BoardPage filters', () => {
  beforeEach(() => {
    installDesktopLayout();
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a chip for each filter with its count, rejected applications in All only', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes);

    const group = await screen.findByRole('group', {
      name: 'Filter by next step',
    });
    expect(
      within(group).getByRole('button', { name: 'All 4 applications' }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole('button', { name: 'Overdue 1 application' }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole('button', {
        name: 'Due in 2 days 1 application',
      }),
    ).toBeInTheDocument();
  });

  it('narrows the cards to the chosen filter and keeps the column counts', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes);

    await user().click(await findChip('Overdue 1 application'));

    const applied = screen.getByRole('region', { name: 'Applied' });
    expect(within(applied).getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.queryByText('Lumo Health')).not.toBeInTheDocument();
    expect(screen.queryByText('Nimbus Labs')).not.toBeInTheDocument();
    expect(screen.queryByText('Birchway Retail')).not.toBeInTheDocument();

    // The screening column still counts its application, but shows no card.
    const screening = screen.getByRole('region', { name: 'Screening' });
    expect(within(screening).getByText('1')).toHaveTextContent(
      /^1 application$/,
    );
    expect(within(screening).getByText('No matches')).toBeInTheDocument();
  });

  it('returns to All when the active chip is pressed again', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes);
    const overdue = await findChip('Overdue 1 application');

    await user().click(overdue);
    await user().click(overdue);

    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
  });

  it('reads the filter from the URL on load', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes, { initialEntries: ['/?filter=soon'] });

    expect(await findChip('Due in 2 days 1 application')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('shows All for an unknown filter value', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes, { initialEntries: ['/?filter=bogus'] });

    expect(await findChip('All 4 applications')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
  });

  it('writes the filter with replace and keeps the other parameters', async () => {
    server.use(boardReturns(mixedBoard()));
    const { router } = renderRoutes(routes, {
      initialEntries: ['/?page=2'],
    });

    await user().click(await findChip('Overdue 1 application'));

    expect(router.state.location.search).toBe('?page=2&filter=overdue');
    expect(router.state.historyAction).toBe('REPLACE');

    await user().click(
      screen.getByRole('button', { name: 'All 4 applications' }),
    );

    expect(router.state.location.search).toBe('?page=2');
  });

  it('shows the no-match panel and moves focus to All after Clear filters', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [buildBoardCard({ nextStepAt: localDay(10).toISOString() })],
        }),
      ),
    );
    renderRoutes(routes);

    await user().click(await findChip('Overdue 0 applications'));

    expect(
      screen.getByText('No applications match this filter'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Stages' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('No applications match')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    await user().click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(screen.getByRole('region', { name: 'Stages' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'All 1 application' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', { name: 'All 1 application' }),
    ).toHaveFocus();
  });

  it('announces how many applications the filter shows', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(routes);

    await user().click(await findChip('Overdue 1 application'));

    expect(screen.getByText('1 application shown')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('clears the filter when the user leaves the board through a link', async () => {
    server.use(boardReturns(mixedBoard()));
    renderRoutes(linkRoutes, { initialEntries: ['/?filter=overdue'] });

    expect(await findChip('Overdue 1 application')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user().click(screen.getByRole('link', { name: 'Board link' }));

    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('reads the URL again when the user goes Back', async () => {
    server.use(boardReturns(mixedBoard()));
    const { router } = renderRoutes(linkRoutes);

    await user().click(
      await screen.findByRole('link', { name: 'Due soon link' }),
    );
    expect(await findChip('Due in 2 days 1 application')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user().click(await findChip('Overdue 1 application'));
    expect(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // The entry before the link had no filter.
    await act(async () => {
      await router.navigate(-1);
    });

    expect(
      screen.getByRole('button', { name: 'All 4 applications' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

function user() {
  return userEvent.setup();
}
