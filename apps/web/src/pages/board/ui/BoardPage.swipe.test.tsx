import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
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

// Applied has an overdue card, Screening one card due in two days, Rejected one card. The other
// stages are empty. Stages are in status order: Wishlist, Applied, Screening, Interview, Offer, Rejected.
function sampleBoard() {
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
    rejected: [buildBoardCard({ company: 'Old Co' })],
  });
}

// The viewport of the test environment (jsdom's default). The edge bands are 24 px from each side.
const WIDTH = window.innerWidth;
const Y = 300;

type PointerInit = {
  pointerId?: number;
  isPrimary?: boolean;
  pointerType?: string;
};

/** A touch that goes from `from` to `to` on the x axis, `dy` pixels down the y axis, as two events. */
function swipe(
  target: HTMLElement,
  from: number,
  to: number,
  { dy = 0, ...init }: PointerInit & { dy?: number } = {},
) {
  const base = {
    pointerId: 1,
    isPrimary: true,
    pointerType: 'touch',
    ...init,
  };
  fireEvent.pointerDown(target, { ...base, clientX: from, clientY: Y });
  fireEvent.pointerUp(target, { ...base, clientX: to, clientY: Y + dy });
}

function tab(name: string) {
  return screen.getByRole('tab', { name: new RegExp(`^${name} `) });
}

function panel() {
  return screen.getByRole('tabpanel');
}

/** The slide direction the panel carries, or null when no slide is set. */
function slideOf(): string | null {
  return (
    panel().querySelector('[data-slide]')?.getAttribute('data-slide') ?? null
  );
}

async function openBoard(search = '') {
  server.use(boardReturns(sampleBoard()));
  const { router } = renderRoutes(routes, {
    initialEntries: [`/${search}`],
  });
  await screen.findByRole('tablist');
  return router;
}

describe('BoardPage swipe between stages on mobile', () => {
  beforeEach(() => {
    // Only Date is faked; timers and the network stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as { visualViewport?: unknown }).visualViewport;
  });

  it('moves to the next stage on a swipe to the left, with the panel, the URL and the New link following', async () => {
    const router = await openBoard();
    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');

    swipe(panel(), 200, 120);

    expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Lumo Health');
    expect(within(panel()).queryByText('Acme Corp')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?stage=screening');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(
      screen.getByRole('link', { name: 'New application' }),
    ).toHaveAttribute('href', '/applications/new?stage=screening');
  });

  it('moves back to the previous stage on a swipe to the right', async () => {
    const router = await openBoard('?stage=screening');

    swipe(panel(), 120, 200);

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveTextContent('Acme Corp');
    // Applied is the default stage, so it is left out of the URL.
    expect(router.state.location.search).toBe('');
  });

  it('does nothing on a swipe to the right from the first stage', async () => {
    const router = await openBoard('?stage=wishlist');
    swipe(panel(), 120, 200);
    expect(tab('Wishlist')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('?stage=wishlist');
  });

  it('does nothing on a swipe to the left from the last stage', async () => {
    const last = await openBoard('?stage=rejected');
    swipe(panel(), 200, 120);
    expect(tab('Rejected')).toHaveAttribute('aria-selected', 'true');
    expect(last.state.location.search).toBe('?stage=rejected');
  });

  it('ignores a mouse drag', async () => {
    const router = await openBoard();

    swipe(panel(), 200, 120, { pointerType: 'mouse' });

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a mostly vertical move', async () => {
    const router = await openBoard();

    swipe(panel(), 200, 120, { dy: 120 });

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a swipe that the browser cancels', async () => {
    const router = await openBoard();
    const target = panel();

    fireEvent.pointerDown(target, {
      pointerId: 1,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 200,
      clientY: Y,
    });
    fireEvent.pointerCancel(target, {
      pointerId: 1,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 120,
      clientY: Y,
    });
    fireEvent.pointerUp(target, {
      pointerId: 1,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 120,
      clientY: Y,
    });

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a second finger: the swipe of the first one is dropped', async () => {
    const router = await openBoard();
    const target = panel();

    fireEvent.pointerDown(target, {
      pointerId: 1,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 200,
      clientY: Y,
    });
    fireEvent.pointerDown(target, {
      pointerId: 2,
      isPrimary: false,
      pointerType: 'touch',
      clientX: 200,
      clientY: Y,
    });
    fireEvent.pointerUp(target, {
      pointerId: 1,
      isPrimary: true,
      pointerType: 'touch',
      clientX: 120,
      clientY: Y,
    });

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a touch that starts within 24 px of the right edge', async () => {
    const router = await openBoard();

    // Starts near the right edge and swipes left, which would otherwise go to the next stage.
    swipe(panel(), WIDTH - 10, WIDTH - 90);

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a touch that starts within 24 px of the left edge', async () => {
    const router = await openBoard();

    // Starts near the left edge and swipes right, which would otherwise go to the previous stage.
    swipe(panel(), 10, 90);

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('moves to the next stage for a swipe that starts on the Move button, and opens no stage picker', async () => {
    const router = await openBoard();
    const move = screen.getByRole('button', {
      name: 'Move Acme Corp to another stage',
    });

    swipe(move, 200, 120);

    expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('?stage=screening');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('ignores a swipe that starts on the tab row', async () => {
    const router = await openBoard();

    swipe(tab('Applied'), 200, 120);

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('ignores a swipe while the page is pinch-zoomed in', async () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { scale: 2 },
    });
    const router = await openBoard();

    swipe(panel(), 200, 120);

    expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('');
  });

  it('shows a stage whose cards a chip hides, with "No matches", and does not skip it', async () => {
    const router = await openBoard('?filter=overdue');
    expect(panel()).toHaveTextContent('Acme Corp');

    swipe(panel(), 200, 120);

    // Screening's only card is due in two days, so the overdue chip hides it.
    expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
    expect(within(panel()).getByText('No matches')).toBeInTheDocument();
    expect(router.state.location.search).toBe(
      '?filter=overdue&stage=screening',
    );
  });

  it('marks the panel with the direction of each swipe, and has no mark on the first render', async () => {
    await openBoard();
    expect(slideOf()).toBeNull();

    swipe(panel(), 200, 120);
    expect(slideOf()).toBe('next');

    swipe(panel(), 120, 200);
    expect(slideOf()).toBe('previous');
  });

  it('clears the slide on a tab tap, so the tab change does not animate', async () => {
    await openBoard();
    swipe(panel(), 200, 120);
    expect(slideOf()).toBe('next');

    await userEvent.setup().click(tab('Interview'));

    expect(tab('Interview')).toHaveAttribute('aria-selected', 'true');
    expect(slideOf()).toBeNull();
  });

  it('does not replay a slide when the stage changes from elsewhere', async () => {
    const router = await openBoard();
    swipe(panel(), 200, 120);
    expect(slideOf()).toBe('next');

    act(() => {
      void router.navigate('/?stage=interview');
    });
    expect(tab('Interview')).toHaveAttribute('aria-selected', 'true');
    expect(slideOf()).toBeNull();

    // Back to Screening from the URL: the old swipe must not play again.
    act(() => {
      void router.navigate('/?stage=screening');
    });
    expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
    expect(slideOf()).toBeNull();
  });

  it('does not open a card on the click that follows a swipe', async () => {
    await openBoard();
    swipe(panel(), 200, 120);
    const link = screen.getByRole('link', { name: /^Lumo Health/ });

    fireEvent.click(link, { detail: 1 });

    expect(screen.queryByText('Application page')).not.toBeInTheDocument();
  });

  it('opens a card on a tap that comes after a swipe', async () => {
    await openBoard();
    swipe(panel(), 200, 120);
    const link = screen.getByRole('link', { name: /^Lumo Health/ });

    await userEvent.setup().click(link);

    expect(await screen.findByText('Application page')).toBeInTheDocument();
  });
});
