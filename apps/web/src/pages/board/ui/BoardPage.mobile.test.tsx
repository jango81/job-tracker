import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import { problemResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { DESKTOP_QUERY } from '@/shared/lib';
import { BoardPage } from './BoardPage';

const routes = [
  { path: '/', Component: BoardPage },
  { path: '/applications/:id', Component: () => <p>Application page</p> },
];

// A fixed instant. Dates are local noon `days` calendar days from its local day, so the
// expectations hold in every time zone.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number): Date {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + days, 12);
}

// Applied has an overdue card and a later one, Interview has one card due later, Rejected has one
// card. Wishlist and Offer are empty; Screening holds a card due in two days.
function sampleBoard() {
  return buildBoard({
    applied: [
      buildBoardCard({
        company: 'Acme Corp',
        nextStepAt: localDay(-1).toISOString(),
      }),
      buildBoardCard({
        company: 'Birchway',
        nextStepAt: localDay(9).toISOString(),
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
    rejected: [buildBoardCard({ company: 'Old Co' })],
  });
}

function tab(name: string) {
  return screen.getByRole('tab', { name: new RegExp(`^${name} `) });
}

function panel() {
  return screen.getByRole('tabpanel');
}

function user() {
  return userEvent.setup();
}

describe('BoardPage on mobile', () => {
  beforeEach(() => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows six stage tabs with unfiltered counts and selects Applied', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);

    const tabs = await screen.findAllByRole('tab');

    expect(tabs.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Wishlist 0 applications',
      'Applied 2 applications',
      'Screening 1 application',
      'Interview 1 application',
      'Offer 0 applications',
      'Rejected 1 application',
    ]);
    expect(
      screen.getByRole('tab', { name: 'Applied 2 applications' }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('tab', { name: 'Wishlist 0 applications' }),
    ).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('region', { name: /Stages|Applied/ })).toBeNull();
  });

  it('points only the selected tab at the one panel that is rendered', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    const applied = await screen.findByRole('tab', {
      name: 'Applied 2 applications',
    });

    expect(applied).toHaveAttribute('aria-controls', panel().id);
    expect(panel()).toHaveAttribute('aria-labelledby', applied.id);
    expect(
      screen.getByRole('tab', { name: 'Wishlist 0 applications' }),
    ).not.toHaveAttribute('aria-controls');
  });

  it('shows only the selected stage and writes the choice with replace', async () => {
    const router = renderRoutes(routes).router;
    server.use(boardReturns(sampleBoard()));
    await user().click(await screen.findByRole('tab', { name: /^Interview / }));

    expect(panel()).toHaveTextContent('Nimbus Labs');
    expect(within(panel()).queryByText('Acme Corp')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?stage=interview');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('moves between stages with the arrow keys', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    const applied = await screen.findByRole('tab', { name: /^Applied / });

    applied.focus();
    await user().keyboard('{ArrowRight}');

    expect(tab('Screening')).toHaveFocus();
    expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Lumo Health');
  });

  it('opens the stage named in the URL', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes, { initialEntries: ['/?stage=interview'] });

    expect(
      await screen.findByRole('tab', { name: /^Interview / }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Nimbus Labs');
  });

  it('restores the selected tab when Back returns from a card', async () => {
    server.use(boardReturns(sampleBoard()));
    const { router } = renderRoutes(routes);
    await user().click(await screen.findByRole('tab', { name: /^Interview / }));
    await user().click(screen.getByRole('link', { name: /^Nimbus Labs/ }));
    expect(await screen.findByText('Application page')).toBeInTheDocument();

    act(() => {
      void router.navigate(-1);
    });

    expect(
      await screen.findByRole('tab', { name: /^Interview / }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Nimbus Labs');
  });

  it('keeps the counts under a chip and shows "No matches" for a stage the chip hides', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await user().click(await screen.findByRole('tab', { name: /^Interview / }));
    await user().click(
      await screen.findByRole('button', { name: 'Overdue 1 application' }),
    );

    // Interview's only card is due in ten days, so the overdue chip hides it. The counts stay.
    expect(
      screen.getByRole('tab', { name: 'Interview 1 application' }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(within(panel()).getByText('No matches')).toBeInTheDocument();
    expect(panel()).not.toHaveTextContent('Nimbus Labs');
    expect(screen.getByText('1 application matches')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('replaces the tabs with "No applications match" when nothing matches, and Clear filters returns to the same stage', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await user().click(await screen.findByRole('tab', { name: /^Interview / }));
    await user().type(
      screen.getByRole('searchbox', { name: 'Search applications' }),
      'zzz',
    );

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByText('No applications match “zzz”')).toBeInTheDocument();

    await user().click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(screen.getByRole('tab', { name: /^Interview / })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(panel()).toHaveTextContent('Nimbus Labs');
  });

  it('shows the tabs with zero counts and the start panel on an empty board', async () => {
    server.use(boardReturns(buildBoard()));
    renderRoutes(routes);

    expect(
      await screen.findByRole('heading', { name: 'Start your search' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: 'Applied 0 applications' }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(
      screen.queryByText('No applications in Applied'),
    ).not.toBeInTheDocument();
  });

  it('shows the empty stage with the mobile hint', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await user().click(await screen.findByRole('tab', { name: /^Offer / }));

    expect(
      within(panel()).getByText('No applications in Offer'),
    ).toBeInTheDocument();
    expect(
      within(panel()).getByText('Use Move on a card to bring it here.'),
    ).toBeInTheDocument();
  });

  it('swaps to the desktop columns when the viewport grows and keeps the stage', async () => {
    const media = installMatchMedia();
    server.use(boardReturns(sampleBoard()));
    const { router } = renderRoutes(routes, {
      initialEntries: ['/?stage=interview'],
    });
    await screen.findByRole('tab', { name: /^Interview / });

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'Interview' }),
    ).toHaveTextContent('Nimbus Labs');
    expect(router.state.location.search).toBe('?stage=interview');

    // Back to the mobile layout: the tabs open on the same stage.
    act(() => {
      media.setMatch(DESKTOP_QUERY, false);
    });

    expect(
      await screen.findByRole('tab', { name: /^Interview / }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Nimbus Labs');
  });
});

describe('the mobile New application button', () => {
  it('opens the form in the stage on screen and follows a tab change', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    expect(
      await screen.findByRole('link', { name: 'New application' }),
    ).toHaveAttribute('href', '/applications/new?stage=applied');

    await user().click(screen.getByRole('tab', { name: /^Interview / }));

    expect(
      screen.getByRole('link', { name: 'New application' }),
    ).toHaveAttribute('href', '/applications/new?stage=interview');
  });

  it('is the only New application link on the mobile layout, with its visible text', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await screen.findByRole('tab', { name: /^Applied / });

    const links = screen.getAllByRole('link', { name: 'New application' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('New');
  });

  it('is not shown on the empty board, which links to the form from its start panel', async () => {
    server.use(boardReturns(buildBoard()));
    renderRoutes(routes);
    await screen.findByRole('heading', { name: 'Start your search' });

    expect(
      screen.queryByRole('link', { name: 'New application' }),
    ).not.toBeInTheDocument();
  });

  it('is not shown while the board loads', () => {
    server.use(http.get(BOARD_URL, () => new Promise(() => undefined)));
    renderRoutes(routes);

    expect(
      screen.queryByRole('link', { name: 'New application' }),
    ).not.toBeInTheDocument();
  });

  it('is shown after a failed first load, so the form stays one tap away', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');

    expect(
      screen.getByRole('link', { name: 'New application' }),
    ).toHaveAttribute('href', '/applications/new?stage=applied');
  });

  it('is the header link, and the only one, on the desktop layout', async () => {
    installDesktopLayout();
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    const links = await screen.findAllByRole('link', {
      name: 'New application',
    });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/applications/new');
  });
});

describe('the stages with matches on mobile', () => {
  beforeEach(() => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('names the other stages with matches when the open stage shows "No matches"', async () => {
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await user().click(await screen.findByRole('tab', { name: /^Interview / }));
    await user().click(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    );

    expect(within(panel()).getByText('No matches')).toBeInTheDocument();
    expect(
      within(panel()).getByText('Matches in Applied.'),
    ).toBeInTheDocument();
  });
});
