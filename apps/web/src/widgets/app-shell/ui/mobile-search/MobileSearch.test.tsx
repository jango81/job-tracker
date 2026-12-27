import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '../../../../../test/match-media';
import {
  boardReturns,
  buildBoard,
} from '../../../../../test/msw/handlers/board';
import { server } from '../../../../../test/msw/server';
import {
  buildSearchBoard,
  openSearch,
  renderMobileSearch,
  SEARCH_NOW,
} from '../../../../../test/mobile-search';
import { DESKTOP_QUERY } from '@/shared/lib';

import { MobileSearch } from './MobileSearch';

/** Renders the search of this widget over a page; the other options are the helper's. */
function renderSearch(
  options: Omit<Parameters<typeof renderMobileSearch>[0], 'Search'> = {},
) {
  return renderMobileSearch({ Search: MobileSearch, ...options });
}

beforeEach(() => {
  // Only Date is faked; timers and the network stay real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SEARCH_NOW);
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

function user() {
  return userEvent.setup();
}

describe('search button', () => {
  it('is a button named Search that announces the layer it opens', async () => {
    renderSearch();

    const button = screen.getByRole('button', { name: 'Search' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await openSearch(user());

    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('requests the board only once the search is open', async () => {
    let boardRequests = 0;
    server.use(
      boardReturns(buildBoard(), () => {
        boardRequests += 1;
      }),
    );
    renderSearch();

    expect(boardRequests).toBe(0);

    await openSearch(user());
    await waitFor(() => {
      expect(boardRequests).toBe(1);
    });
  });

  it('does not request the board again when it opens with cached data', async () => {
    let boardRequests = 0;
    const { board } = buildSearchBoard();
    server.use(
      boardReturns(board, () => {
        boardRequests += 1;
      }),
    );
    renderSearch({
      seed: (queryClient) => {
        // Cached data is fresh for 30 seconds, as in the app.
        queryClient.setDefaultOptions({
          queries: { retry: false, staleTime: 30_000 },
        });
        queryClient.setQueryData(['board'], board);
      },
    });

    const dialog = await openSearch(user());

    expect(boardRequests).toBe(0);
    expect(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    ).toBeInTheDocument();
  });

  it('grows the layer from the position of the button', async () => {
    renderSearch();
    const button = screen.getByRole('button', { name: 'Search' });
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      left: 300,
      top: 8,
      width: 44,
      height: 44,
      right: 344,
      bottom: 52,
      x: 300,
      y: 8,
      toJSON: () => ({}),
    } as DOMRect);

    const dialog = await openSearch(user());

    expect(dialog.style.getPropertyValue('--reveal-x')).toBe('322px');
    expect(dialog.style.getPropertyValue('--reveal-y')).toBe('30px');
  });
});

describe('opening and closing', () => {
  it('moves focus into the search field when it opens', async () => {
    renderSearch();

    await openSearch(user());

    expect(
      screen.getByRole('searchbox', {
        name: 'Search applications and contacts',
      }),
    ).toHaveFocus();
  });

  it('closes on Escape and returns focus to the search button', async () => {
    renderSearch();
    const button = screen.getByRole('button', { name: 'Search' });
    const keyboard = user();
    await openSearch(keyboard);

    await keyboard.keyboard('{Escape}');

    expect(
      screen.queryByRole('dialog', { name: 'Search' }),
    ).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('closes on Cancel and returns focus to the search button', async () => {
    renderSearch();
    const button = screen.getByRole('button', { name: 'Search' });
    const clicks = user();
    const dialog = await openSearch(clicks);

    await clicks.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(
      screen.queryByRole('dialog', { name: 'Search' }),
    ).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('empties the query when it closes', async () => {
    const { board } = buildSearchBoard();
    server.use(boardReturns(board));
    renderSearch();
    const keyboard = user();
    const first = await openSearch(keyboard);
    await keyboard.type(
      within(first).getByRole('searchbox', {
        name: 'Search applications and contacts',
      }),
      'lumo',
    );

    await keyboard.keyboard('{Escape}');
    const dialog = await openSearch(keyboard);

    expect(
      within(dialog).getByRole('searchbox', {
        name: 'Search applications and contacts',
      }),
    ).toHaveValue('');
  });

  it('closes when a result opens its application, and moves focus to the page', async () => {
    const { board, cards } = buildSearchBoard();
    server.use(boardReturns(board));
    const { router } = renderSearch();
    const clicks = user();
    const dialog = await openSearch(clicks);
    await clicks.type(
      within(dialog).getByRole('searchbox', {
        name: 'Search applications and contacts',
      }),
      'lumo',
    );

    await clicks.click(
      within(dialog).getByRole('link', { name: /Lumo Health/ }),
    );

    expect(router.state.location.pathname).toBe(
      `/applications/${cards.lumo.id}`,
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Search' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('stays closed when Back returns to the page it was opened on', async () => {
    const { board } = buildSearchBoard();
    server.use(boardReturns(board));
    const { router } = renderSearch();
    const clicks = user();
    const dialog = await openSearch(clicks);
    await clicks.type(
      within(dialog).getByRole('searchbox', {
        name: 'Search applications and contacts',
      }),
      'lumo',
    );
    await clicks.click(
      within(dialog).getByRole('link', { name: /Lumo Health/ }),
    );
    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });

    await act(() => router.navigate(-1));

    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.queryByRole('dialog', { name: 'Search' }),
    ).not.toBeInTheDocument();
  });

  it('closes when the viewport reaches the desktop layout', async () => {
    const media = installMatchMedia(false);
    renderSearch();
    await openSearch(user());

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(
      screen.queryByRole('dialog', { name: 'Search' }),
    ).not.toBeInTheDocument();
  });

  it('moves focus to the page, not the search button hidden by the desktop layout', async () => {
    const media = installMatchMedia(false);
    renderSearch();
    await openSearch(user());

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });
  });
});
