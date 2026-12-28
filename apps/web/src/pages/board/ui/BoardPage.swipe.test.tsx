import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '../../../../test/match-media';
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

/** The content of the selected stage: the element that moves with the finger, the panel's only child. */
function contentOf(): HTMLElement {
  return panel().firstElementChild as HTMLElement;
}

/**
 * Fakes the timers the return animation uses, after the board has opened (its requests and waits run
 * on real timers). The return then runs when the test advances the clock.
 */
function freezeTimers() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
}

/** Runs the return animation to its end (SWIPE_RETURN_MS, 200 ms). */
function finishReturn() {
  vi.advanceTimersByTime(200);
}

/** One touch event on `target` at `x` (and `y`); the touch is the primary one unless `init` says otherwise. */
function touchEvent(
  type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
  target: HTMLElement,
  { x, y = Y, ...init }: PointerInit & { x: number; y?: number },
) {
  fireEvent[type](target, {
    pointerId: 1,
    isPrimary: true,
    pointerType: 'touch',
    ...init,
    clientX: x,
    clientY: y,
  });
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

  describe('the content follows the finger', () => {
    it('moves the content with a sideways move, and the stage stays until the release', async () => {
      await openBoard();

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 160 });

      // 40 px to the left: the first 10 px are not moved with, so 30 px follow.
      expect(contentOf().style.transform).toBe('translateX(-30px)');
      expect(within(panel()).getByText('Acme Corp')).toBeInTheDocument();
      expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    });

    it('does not follow before 10 px, so a small move leaves the content still', async () => {
      await openBoard();

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 195 });

      expect(contentOf().style.transform).toBe('');
    });

    it('does not follow a mostly vertical move, so the page scrolls without a jitter', async () => {
      await openBoard();

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 188, y: Y + 40 });

      expect(contentOf().style.transform).toBe('');
    });

    it('does not follow a mouse drag', async () => {
      await openBoard();

      touchEvent('pointerDown', panel(), { x: 200, pointerType: 'mouse' });
      touchEvent('pointerMove', panel(), { x: 160, pointerType: 'mouse' });

      expect(contentOf().style.transform).toBe('');
    });

    it('moves at a quarter of the distance past the first stage, where there is no neighbour', async () => {
      await openBoard('?stage=wishlist');

      touchEvent('pointerDown', panel(), { x: 120 });
      touchEvent('pointerMove', panel(), { x: 180 });

      // 60 px to the right: 50 px past the threshold, a quarter of it.
      expect(contentOf().style.transform).toBe('translateX(12.5px)');
    });

    it('moves at a quarter of the distance past the last stage, where there is no neighbour', async () => {
      await openBoard('?stage=rejected');

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 140 });

      expect(contentOf().style.transform).toBe('translateX(-12.5px)');
    });

    it('brings the content back after a short swipe, and leaves no transform behind', async () => {
      const router = await openBoard();
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });
      expect(contentOf().style.transform).toBe('translateX(-20px)');

      touchEvent('pointerUp', panel(), { x: 170 });

      expect(contentOf().style.transform).toBe('translateX(0px)');
      expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
      expect(router.state.location.search).toBe('');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
    });

    it('brings the content back on pointercancel, and changes no stage', async () => {
      const router = await openBoard();
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });

      touchEvent('pointerCancel', panel(), { x: 170 });

      expect(contentOf().style.transform).toBe('translateX(0px)');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
      expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
      expect(router.state.location.search).toBe('');
    });

    it('brings the content back when a second finger lands on the panel, and the first finger no longer swipes', async () => {
      const router = await openBoard();
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });

      touchEvent('pointerDown', panel(), {
        x: 170,
        pointerId: 2,
        isPrimary: false,
      });
      expect(contentOf().style.transform).toBe('translateX(0px)');

      touchEvent('pointerUp', panel(), { x: 100 });
      expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
      expect(router.state.location.search).toBe('');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
    });

    it('ignores the release of another pointer during the follow, and returns the content on the release of the first', async () => {
      await openBoard();
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });

      touchEvent('pointerUp', panel(), {
        x: 170,
        pointerId: 2,
        isPrimary: false,
      });
      expect(contentOf().style.transform).toBe('translateX(-20px)');

      touchEvent('pointerUp', panel(), { x: 170 });
      expect(contentOf().style.transform).toBe('translateX(0px)');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
      expect(tab('Applied')).toHaveAttribute('aria-selected', 'true');
    });

    it('returns the content after a followed swipe past the first stage, and leaves no transform', async () => {
      const router = await openBoard('?stage=wishlist');
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 120 });
      touchEvent('pointerMove', panel(), { x: 180 });
      expect(contentOf().style.transform).toBe('translateX(12.5px)');

      touchEvent('pointerUp', panel(), { x: 180 });

      expect(contentOf().style.transform).toBe('translateX(0px)');
      expect(router.state.location.search).toBe('?stage=wishlist');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
    });

    it('returns the content after a followed swipe past the last stage, and leaves no transform', async () => {
      const router = await openBoard('?stage=rejected');
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 140 });

      touchEvent('pointerUp', panel(), { x: 140 });

      expect(contentOf().style.transform).toBe('translateX(0px)');
      expect(router.state.location.search).toBe('?stage=rejected');
      finishReturn();
      expect(contentOf().style.transform).toBe('');
    });

    it('keeps the offset of a new touch that starts during the return, once the old return would have ended', async () => {
      await openBoard();
      freezeTimers();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });
      touchEvent('pointerUp', panel(), { x: 170 });
      vi.advanceTimersByTime(100);

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 165 });
      expect(contentOf().style.transform).toBe('translateX(-25px)');

      // The old return would have ended by now; the new touch's offset must survive it.
      vi.advanceTimersByTime(200);
      expect(contentOf().style.transform).toBe('translateX(-25px)');

      touchEvent('pointerUp', panel(), { x: 165 });
      finishReturn();
      expect(contentOf().style.transform).toBe('');
    });

    it('leaves the new content with no inline transform and the next slide after a successful swipe', async () => {
      await openBoard();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 120 });
      expect(contentOf().style.transform).toBe('translateX(-70px)');

      touchEvent('pointerUp', panel(), { x: 120 });

      expect(within(panel()).getByText('Lumo Health')).toBeInTheDocument();
      expect(contentOf().style.transform).toBe('');
      expect(contentOf()).toHaveAttribute('data-slide', 'next');
    });

    it('takes the stage change from a URL navigation during the touch, and the new content starts at rest', async () => {
      const router = await openBoard();
      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 170 });

      act(() => {
        void router.navigate('/?stage=interview');
      });
      expect(tab('Interview')).toHaveAttribute('aria-selected', 'true');
      expect(contentOf().style.transform).toBe('');

      touchEvent('pointerUp', panel(), { x: 100 });
      expect(tab('Interview')).toHaveAttribute('aria-selected', 'true');
    });

    it('does not follow under reduced motion, and the stage still changes on a swipe', async () => {
      installMatchMedia().setMatch('(prefers-reduced-motion: reduce)', true);
      const router = await openBoard();

      touchEvent('pointerDown', panel(), { x: 200 });
      touchEvent('pointerMove', panel(), { x: 160 });
      expect(contentOf().style.transform).toBe('');

      touchEvent('pointerUp', panel(), { x: 120 });
      expect(tab('Screening')).toHaveAttribute('aria-selected', 'true');
      expect(router.state.location.search).toBe('?stage=screening');
    });
  });
});
