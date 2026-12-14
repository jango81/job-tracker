import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { guardedRoutes } from '../../../../test/guarded-routes';
import {
  buildUser,
  logoutSucceeds,
  meReturns,
  problemResponse,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { installMatchMedia } from '../../../../test/match-media';
import { buildAccessToken } from '../../../../test/access-token';
import { setAccessToken } from '@/shared/api';
import { readUserStorage, THEME_STORAGE_KEY } from '@/shared/lib';
import { RECENT_SEARCHES_NAMESPACE } from '../config/mobile-search';
import { DESKTOP_QUERY } from '../model/use-is-desktop';

const ACCESS_TOKEN = buildAccessToken('access-token');
const USER = buildUser();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  setAccessToken(null);
});

/** Renders a signed-in page of the app inside the shell and waits until the session is known. */
async function renderShell(path: string) {
  server.use(refreshSucceeds(ACCESS_TOKEN), meReturns(USER));
  const rendered = renderRoutes(guardedRoutes, { initialEntries: [path] });
  await screen.findByText(`Signed in as ${USER.email}`);
  return rendered;
}

function mainNavigation() {
  return screen.getByRole('navigation', { name: 'Main' });
}

/** The open menu. Its dialog is the only element with that name. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open menu' }));
  return screen.findByRole('dialog', { name: 'Menu' });
}

describe('AppShell navigation', () => {
  it('links the Board and Contacts pages of the sidebar', async () => {
    await renderShell('/');

    expect(
      within(mainNavigation()).getByRole('link', { name: 'Board' }),
    ).toHaveAttribute('href', '/');
    expect(
      within(mainNavigation()).getByRole('link', { name: 'Contacts' }),
    ).toHaveAttribute('href', '/contacts');
  });

  it('marks Board as the current page on /', async () => {
    await renderShell('/');

    const nav = within(mainNavigation());
    expect(nav.getByRole('link', { name: 'Board' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.getByRole('link', { name: 'Contacts' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('marks Contacts as the current page on /contacts', async () => {
    await renderShell('/contacts');

    const nav = within(mainNavigation());
    expect(nav.getByRole('link', { name: 'Contacts' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.getByRole('link', { name: 'Board' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('keeps Board marked as the section of an application page', async () => {
    await renderShell('/applications/abc');

    expect(
      within(mainNavigation()).getByRole('link', { name: 'Board' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('shows the planned pages as disabled links with no destination', async () => {
    await renderShell('/');

    for (const name of [/Vacancy match/, /Interview prep/]) {
      const link = within(mainNavigation()).getByRole('link', { name });
      expect(link).toHaveAttribute('aria-disabled', 'true');
      expect(link).not.toHaveAttribute('href');
      expect(link).toHaveTextContent('Soon');
    }
  });

  it('moves focus to the page with the skip link and leaves the URL unchanged', async () => {
    const user = userEvent.setup();
    const { router } = await renderShell('/contacts');

    await user.click(screen.getByRole('link', { name: 'Skip to content' }));

    expect(screen.getByRole('main')).toHaveFocus();
    expect(router.state.location.pathname).toBe('/contacts');
    expect(router.state.location.hash).toBe('');
  });

  it('renders exactly one email and one Sign out while the menu is closed', async () => {
    await renderShell('/');

    expect(screen.getAllByText(USER.email)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1);
  });
});

describe('mobile menu', () => {
  it('opens a dialog named Menu from the top bar button', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const button = screen.getByRole('button', { name: 'Open menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');

    await openMenu(user);

    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('moves focus into the menu, closes on Escape and returns focus to the menu button', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const button = screen.getByRole('button', { name: 'Open menu' });
    const dialog = await openMenu(user);
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: 'Close menu' }),
      ).toHaveFocus();
    });

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Menu' }),
      ).not.toBeInTheDocument();
    });
    expect(button).toHaveFocus();
  });

  it('closes with the Close menu button and returns focus to the menu button', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const button = screen.getByRole('button', { name: 'Open menu' });
    const dialog = await openMenu(user);

    await user.click(
      within(dialog).getByRole('button', { name: 'Close menu' }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Menu' }),
      ).not.toBeInTheDocument();
    });
    expect(button).toHaveFocus();
  });

  it('closes after a navigation and moves focus to the page', async () => {
    const user = userEvent.setup();
    const { router } = await renderShell('/');
    const dialog = await openMenu(user);

    await user.click(within(dialog).getByRole('link', { name: 'Contacts' }));

    expect(router.state.location.pathname).toBe('/contacts');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Menu' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('stays closed when Back returns to the page it was opened on', async () => {
    const user = userEvent.setup();
    const { router } = await renderShell('/');
    const dialog = await openMenu(user);
    await user.click(within(dialog).getByRole('link', { name: 'Contacts' }));
    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });

    await act(() => router.navigate(-1));

    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.queryByRole('dialog', { name: 'Menu' }),
    ).not.toBeInTheDocument();
  });

  it('closes when the viewport grows to the desktop layout', async () => {
    const user = userEvent.setup();
    const media = installMatchMedia(false);
    await renderShell('/');
    await openMenu(user);

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(
      screen.queryByRole('dialog', { name: 'Menu' }),
    ).not.toBeInTheDocument();
  });

  it('moves focus to the page, not the menu button hidden by the desktop layout', async () => {
    const user = userEvent.setup();
    const media = installMatchMedia(false);
    await renderShell('/');
    await openMenu(user);

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });
  });

  it('lists the account, the pages, the planned rows and sign-out inside the menu', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    expect(within(dialog).getByText(USER.email)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Board' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(
      within(dialog).getByRole('link', { name: 'Contacts' }),
    ).toHaveAttribute('href', '/contacts');
    for (const name of [
      /Vacancy match/,
      /Interview prep/,
      /Settings/,
      /Help/,
    ]) {
      expect(within(dialog).getByRole('link', { name })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    }
    expect(
      within(dialog).getByText('Job Tracker · swipe right to close'),
    ).toBeInTheDocument();
  });
});

describe('mobile search in the top bar', () => {
  it('places the search button before the menu button and opens the search layer', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const search = screen.getByRole('button', { name: 'Search' });
    const menu = screen.getByRole('button', { name: 'Open menu' });
    expect(
      search.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(search);

    expect(
      await screen.findByRole('dialog', { name: 'Search' }),
    ).toBeInTheDocument();
  });
});

describe('menu appearance', () => {
  it('offers Light, Dark and Auto, with Auto pressed until a theme is chosen', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    expect(
      within(dialog).getByRole('button', { name: 'Auto' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(dialog).getByRole('button', { name: 'Dark' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('stores Dark and Light as the choice and Auto removes it, and the sidebar toggle follows', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    await user.click(within(dialog).getByRole('button', { name: 'Dark' }));

    expect(
      within(dialog).getByRole('button', { name: 'Dark' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await user.click(within(dialog).getByRole('button', { name: 'Light' }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    await user.click(within(dialog).getByRole('button', { name: 'Auto' }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.click(within(dialog).getByRole('button', { name: 'Dark' }));
    await user.keyboard('{Escape}');
    // The sidebar toggle has the same state: it now offers the light theme.
    expect(
      await screen.findByRole('button', { name: 'Switch to light theme' }),
    ).toBeInTheDocument();
  });
});

describe('sign out from the menu', () => {
  it('signs out and returns to the sign-in page', async () => {
    const user = userEvent.setup();
    server.use(logoutSucceeds());
    const { router } = await renderShell('/');
    const dialog = await openMenu(user);

    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
  });
});

describe('recent searches and the session', () => {
  /** Saves a search in the mobile search, as Enter does, then closes the layer. */
  async function saveRecentSearch(text: string) {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const dialog = await screen.findByRole('dialog', { name: 'Search' });
    await user.type(
      within(dialog).getByRole('searchbox', { name: 'Search applications' }),
      `${text}{Enter}`,
    );
    await user.keyboard('{Escape}');
  }

  it('keeps the recent searches of the signed-in user through a reload of the page', async () => {
    const user = userEvent.setup();
    server.use(boardReturns(buildBoard()));
    await renderShell('/');
    await saveRecentSearch('lumo');

    // A reload drops every React tree and every cache; the session storage of the tab stays.
    cleanup();
    await renderShell('/');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const dialog = await screen.findByRole('dialog', { name: 'Search' });

    expect(
      within(dialog).getByRole('button', { name: 'lumo' }),
    ).toBeInTheDocument();
  });

  it('forgets the recent searches when the user signs out', async () => {
    const user = userEvent.setup();
    server.use(logoutSucceeds(), boardReturns(buildBoard()));
    const { router } = await renderShell('/');
    await saveRecentSearch('lumo');
    expect(readUserStorage(RECENT_SEARCHES_NAMESPACE, USER.id)).not.toBeNull();

    const dialog = await openMenu(user);
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(readUserStorage(RECENT_SEARCHES_NAMESPACE, USER.id)).toBeNull();
  });
});

describe('menu sublabels', () => {
  it('describes the Board and Contacts links with the application and contact counts', async () => {
    const user = userEvent.setup();
    server.use(
      boardReturns(
        buildBoard({
          applied: [buildBoardCard({ contactCount: 2 })],
          rejected: [buildBoardCard({ contactCount: 1 })],
        }),
      ),
    );
    await renderShell('/');
    const dialog = await openMenu(user);

    // The names stay the page names; the counts are only descriptions.
    await waitFor(() => {
      expect(
        within(dialog).getByRole('link', { name: 'Board' }),
      ).toHaveAccessibleDescription('2 applications');
    });
    expect(
      within(dialog).getByRole('link', { name: 'Contacts' }),
    ).toHaveAccessibleDescription('3 people');
  });

  it('requests the board only once the menu is open', async () => {
    const user = userEvent.setup();
    let boardRequests = 0;
    server.use(
      boardReturns(buildBoard(), () => {
        boardRequests += 1;
      }),
    );
    await renderShell('/');

    expect(boardRequests).toBe(0);

    const dialog = await openMenu(user);
    await waitFor(() => {
      expect(boardRequests).toBe(1);
    });
    expect(
      within(dialog).getByRole('link', { name: 'Board' }),
    ).toHaveAccessibleDescription('No applications yet');
  });

  it('shows no sublabels when the board request fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );
    const { queryClient } = await renderShell('/');
    const dialog = await openMenu(user);

    await waitFor(() => {
      expect(queryClient.getQueryState(['board'])?.status).toBe('error');
    });
    expect(
      within(dialog).getByRole('link', { name: 'Board' }),
    ).not.toHaveAccessibleDescription();
    expect(
      within(dialog).getByRole('link', { name: 'Contacts' }),
    ).not.toHaveAccessibleDescription();
  });
});

describe('swipe to close', () => {
  /** Pointer events of one touch gesture on the panel (the dialog element). */
  function touch(
    panel: HTMLElement,
    type: 'pointerDown' | 'pointerMove' | 'pointerUp',
    clientX: number,
    clientY: number,
  ) {
    const init = { pointerId: 1, pointerType: 'touch', clientX, clientY };
    if (type === 'pointerDown') fireEvent.pointerDown(panel, init);
    if (type === 'pointerMove') fireEvent.pointerMove(panel, init);
    if (type === 'pointerUp') fireEvent.pointerUp(panel, init);
  }

  it('closes when the menu is dragged to the right past the close distance', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    touch(dialog, 'pointerDown', 300, 400);
    touch(dialog, 'pointerMove', 330, 402);
    touch(dialog, 'pointerMove', 420, 404);
    touch(dialog, 'pointerUp', 420, 404);

    expect(
      screen.queryByRole('dialog', { name: 'Menu' }),
    ).not.toBeInTheDocument();
  });

  it('snaps back for a short drag and keeps the menu open', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    touch(dialog, 'pointerDown', 300, 400);
    touch(dialog, 'pointerMove', 330, 402);
    expect(dialog.style.getPropertyValue('--swipe-offset')).toBe('30px');
    touch(dialog, 'pointerUp', 330, 402);

    expect(dialog).toBeInTheDocument();
    expect(dialog.style.getPropertyValue('--swipe-offset')).toBe('0px');
  });

  it('leaves a vertical gesture to the page and keeps the menu open', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const dialog = await openMenu(user);

    touch(dialog, 'pointerDown', 300, 400);
    touch(dialog, 'pointerMove', 304, 460);
    touch(dialog, 'pointerUp', 304, 460);

    expect(dialog).toBeInTheDocument();
    expect(dialog.style.getPropertyValue('--swipe-offset')).toBe('0px');
  });

  it('does not follow a link under a drag that ended in a snap back', async () => {
    const user = userEvent.setup();
    const { router } = await renderShell('/');
    const dialog = await openMenu(user);

    touch(dialog, 'pointerDown', 300, 400);
    touch(dialog, 'pointerMove', 330, 402);
    touch(dialog, 'pointerUp', 330, 402);
    fireEvent.click(within(dialog).getByRole('link', { name: 'Contacts' }));

    expect(router.state.location.pathname).toBe('/');
    expect(dialog).toBeInTheDocument();
  });
});
