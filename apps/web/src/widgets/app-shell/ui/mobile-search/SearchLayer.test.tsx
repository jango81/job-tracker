import { act, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { problemResponse } from '../../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
} from '../../../../../test/msw/handlers/board';
import { server } from '../../../../../test/msw/server';
import {
  buildSearchBoard,
  openSearch,
  renderMobileSearch,
  SEARCH_NOW,
  SEARCH_USER_ID,
} from '../../../../../test/mobile-search';
import { RECENT_SEARCHES_KEY_PREFIX } from '../../config/mobile-search';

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
  vi.restoreAllMocks();
});

const OTHER_USER_ID = '11111111-2222-4333-8444-555555555555';

/** Renders the search with the sample board and opens it. */
async function openWithBoard() {
  const { board, cards } = buildSearchBoard();
  server.use(boardReturns(board));
  renderSearch();
  const keyboard = userEvent.setup();
  const dialog = await openSearch(keyboard);
  const field = within(dialog).getByRole('searchbox', {
    name: 'Search applications and contacts',
  });
  return { keyboard, dialog, field, cards };
}

/**
 * Types a search, presses Enter (which saves it as a recent search) and clears the field again, so
 * the idle sections with the recent searches show.
 */
async function submit(keyboard: UserEvent, field: HTMLElement, text: string) {
  await keyboard.clear(field);
  await keyboard.type(field, `${text}{Enter}`);
  await keyboard.clear(field);
}

describe('results', () => {
  it('lists the applications whose company or role matches, each linked to its page', async () => {
    const { keyboard, field, cards } = await openWithBoard();

    await keyboard.type(field, 'lumo');

    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lumo Health/ })).toHaveAttribute(
      'href',
      `/applications/${cards.lumo.id}`,
    );
  });

  it('matches the company and the role, ignoring case and spaces around the text', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, '  DATA ANALYST  ');

    expect(
      screen.getByRole('link', { name: /Nimbus Labs/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Acme Corp/ }),
    ).not.toBeInTheDocument();
  });

  it('shows the idle sections for text that is only spaces', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, '   ');

    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Applications ·/ }),
    ).not.toBeInTheDocument();
  });

  it('announces the number of results politely as the text changes', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, 'data');

    expect(screen.getByText('2 applications found')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('marks the matched text in the company and in the role', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, 'health software');

    const link = screen.getByRole('link', { name: /Lumo Health/ });
    expect(
      within(link).getByText('Health', { selector: 'mark' }),
    ).toBeInTheDocument();
    expect(
      within(link).getByText('Software', { selector: 'mark' }),
    ).toBeInTheDocument();
  });

  it('marks a match in a company whose lowercase form is longer, and keeps the name whole', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, 'İstan');

    const link = screen.getByRole('link', { name: /İstanbul Labs/ });
    expect(
      within(link).getByText('İstan', { selector: 'mark' }),
    ).toBeInTheDocument();
    expect(link).toHaveTextContent('İstanbul Labs');
  });
});

describe('no results', () => {
  it('says there are no results for the text, with a hint', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, 'zzz');

    expect(screen.getByText('No results for “zzz”')).toBeInTheDocument();
    expect(
      screen.getByText('Try a company, a role or a contact’s name.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says no application matches a quick filter that hides them all, with no hint', async () => {
    const { cards } = buildSearchBoard();
    server.use(boardReturns(buildBoard({ applied: [cards.acme] })));
    renderSearch();
    const keyboard = userEvent.setup();
    const dialog = await openSearch(keyboard);

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Interview 0' }),
    );

    expect(
      screen.getByText('No applications match this filter'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Try a company, a role or a contact’s name.'),
    ).not.toBeInTheDocument();
  });
});

describe('clear', () => {
  it('clears the text and the quick filter at once, and keeps focus in the field', async () => {
    const { keyboard, dialog, field } = await openWithBoard();
    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );
    await keyboard.type(field, 'lumo');

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Clear search' }),
    );

    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(
      within(dialog).queryByRole('button', { name: 'Remove filter Overdue' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument();
  });
});

describe('quick filters', () => {
  it('shows each filter with its count over the whole board', async () => {
    const { dialog } = await openWithBoard();

    expect(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Due soon 2' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Interview 1' }),
    ).toBeInTheDocument();
  });

  it('narrows to the overdue applications and leaves rejected ones out', async () => {
    const { keyboard, dialog, field } = await openWithBoard();

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Acme Corp/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Birchway/ }),
    ).not.toBeInTheDocument();
    expect(field).toHaveAttribute('placeholder', 'Narrow down…');
  });

  it('shows applications due in two days or less, today included, and leaves rejected ones out', async () => {
    const { keyboard, dialog } = await openWithBoard();

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Due soon 2' }),
    );

    expect(
      screen.getByRole('link', { name: /Lumo Health/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Polar Payments/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Halo/ }),
    ).not.toBeInTheDocument();
  });

  it('shows the applications of the interview stage', async () => {
    const { keyboard, dialog } = await openWithBoard();

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Interview 1' }),
    );

    expect(
      screen.getByRole('link', { name: /Nimbus Labs/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Acme Corp/ }),
    ).not.toBeInTheDocument();
  });

  it('removes the token with its button and returns to the idle sections', async () => {
    const { keyboard, dialog } = await openWithBoard();
    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Remove filter Overdue' }),
    );

    expect(
      within(dialog).queryByRole('button', { name: 'Remove filter Overdue' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument();
  });

  it('removes the token with Backspace in an empty field', async () => {
    const { keyboard, dialog, field } = await openWithBoard();
    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );
    expect(field).toHaveFocus();

    await keyboard.keyboard('{Backspace}');

    expect(
      within(dialog).queryByRole('button', { name: 'Remove filter Overdue' }),
    ).not.toBeInTheDocument();
  });

  it('removes a character, not the token, when the field has text', async () => {
    const { keyboard, dialog, field } = await openWithBoard();
    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );
    await keyboard.type(field, 'x');

    await keyboard.keyboard('{Backspace}');

    expect(field).toHaveValue('');
    expect(
      within(dialog).getByRole('button', { name: 'Remove filter Overdue' }),
    ).toBeInTheDocument();
  });

  it('narrows by the text as well as by the quick filter', async () => {
    const { keyboard, dialog, field } = await openWithBoard();
    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Overdue 1' }),
    );

    await keyboard.type(field, 'backend');

    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Acme Corp/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Halo/ }),
    ).not.toBeInTheDocument();
  });
});

describe('recent searches', () => {
  it('keeps a search on Enter and shows it when the search opens again', async () => {
    const { keyboard, field } = await openWithBoard();
    await submit(keyboard, field, 'Lumo');
    await keyboard.keyboard('{Escape}');

    const again = await openSearch(keyboard);

    expect(
      within(again).getByRole('button', { name: 'Lumo' }),
    ).toBeInTheDocument();
  });

  it('lists the newest search first and does not repeat one that differs only in case', async () => {
    const { keyboard, field } = await openWithBoard();
    await submit(keyboard, field, 'Lumo');
    await submit(keyboard, field, 'Acme');
    await submit(keyboard, field, 'LUMO');

    const recent = screen.getByRole('region', { name: 'Recent' });
    expect(
      within(recent)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['LUMO', 'Acme']);
  });

  it('keeps at most five searches, dropping the oldest', async () => {
    const { keyboard, field } = await openWithBoard();
    for (const text of ['one', 'two', 'three', 'four', 'five', 'six']) {
      await submit(keyboard, field, text);
    }

    const recent = screen.getByRole('region', { name: 'Recent' });
    expect(
      within(recent)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['six', 'five', 'four', 'three', 'two']);
  });

  it('runs a recent search again when it is tapped', async () => {
    const { keyboard, field } = await openWithBoard();
    await submit(keyboard, field, 'Lumo');
    await keyboard.clear(field);

    await keyboard.click(screen.getByRole('button', { name: 'Lumo' }));

    expect(field).toHaveValue('Lumo');
    expect(field).toHaveFocus();
    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
  });

  it('clears the recent searches, here and after the search reopens', async () => {
    const { keyboard, field, dialog } = await openWithBoard();
    await submit(keyboard, field, 'Lumo');

    await keyboard.click(
      within(dialog).getByRole('button', { name: 'Clear recent searches' }),
    );

    expect(screen.getByText('No recent searches.')).toBeInTheDocument();
    await keyboard.keyboard('{Escape}');
    await openSearch(keyboard);
    expect(screen.getByText('No recent searches.')).toBeInTheDocument();
  });

  it('does not save a search that is only spaces', async () => {
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, '   {Enter}');

    expect(screen.getByText('No recent searches.')).toBeInTheDocument();
  });

  it.each([
    ['not JSON', '{not json'],
    ['a list of the wrong shape', JSON.stringify(['Lumo', 3, null])],
    ['longer than the limit', JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f'])],
  ])(
    'shows no recent searches when the saved value is %s',
    async (_description, saved) => {
      sessionStorage.setItem(
        `${RECENT_SEARCHES_KEY_PREFIX}${SEARCH_USER_ID}`,
        saved,
      );

      await openWithBoard();

      expect(screen.getByText('No recent searches.')).toBeInTheDocument();
    },
  );

  it("never shows another user's recent searches", async () => {
    sessionStorage.setItem(
      `${RECENT_SEARCHES_KEY_PREFIX}${OTHER_USER_ID}`,
      JSON.stringify(['Lumo Health']),
    );

    await openWithBoard();

    expect(screen.getByText('No recent searches.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Lumo Health' }),
    ).not.toBeInTheDocument();
  });

  it('still searches when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { keyboard, field } = await openWithBoard();

    await keyboard.type(field, 'Lumo{Enter}');

    expect(
      screen.getByRole('link', { name: /Lumo Health/ }),
    ).toBeInTheDocument();
    // The search is kept for this open layer; it cannot be kept after a reopen.
    await keyboard.clear(field);
    expect(screen.getByRole('button', { name: 'Lumo' })).toBeInTheDocument();
    await keyboard.keyboard('{Escape}');
    await openSearch(keyboard);
    expect(screen.getByText('No recent searches.')).toBeInTheDocument();
  });
});

describe('board data', () => {
  it('shows a loading message, never "no results", while the board loads', async () => {
    const { board } = buildSearchBoard();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await gate;
        return HttpResponse.json(board);
      }),
    );
    renderSearch();
    const keyboard = userEvent.setup();
    const dialog = await openSearch(keyboard);
    const field = within(dialog).getByRole('searchbox', {
      name: 'Search applications and contacts',
    });
    // Without data the quick filters show no counts.
    expect(
      within(dialog).getByRole('button', { name: 'Overdue' }),
    ).toBeInTheDocument();

    await keyboard.type(field, 'lumo');

    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading your applications…',
    );
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();

    await act(async () => {
      release();
    });

    expect(
      await screen.findByRole('link', { name: /Lumo Health/ }),
    ).toBeInTheDocument();
  });

  it('shows the error, never "no results", when the board fails to load', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );
    renderSearch();
    const keyboard = userEvent.setup();
    const dialog = await openSearch(keyboard);
    const field = within(dialog).getByRole('searchbox', {
      name: 'Search applications and contacts',
    });

    await keyboard.type(field, 'lumo');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your applications.',
    );
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();
  });
});

describe('next-step tones over the day', () => {
  it('keeps the quick filter counts of the cached board when the layer opens on the next day', async () => {
    const { board } = buildSearchBoard();
    let boardRequests = 0;
    server.use(
      boardReturns(board, () => {
        boardRequests += 1;
      }),
    );
    renderSearch({
      seed: (queryClient) => {
        // The cached board stays fresh, so opening the layer the next day does not load it again.
        queryClient.setDefaultOptions({
          queries: { retry: false, staleTime: Infinity },
        });
        queryClient.setQueryData(['board'], board);
      },
    });
    const keyboard = userEvent.setup();
    const first = await openSearch(keyboard);
    expect(
      within(first).getByRole('button', { name: 'Overdue 1' }),
    ).toBeInTheDocument();
    expect(
      within(first).getByRole('button', { name: 'Due soon 2' }),
    ).toBeInTheDocument();
    await keyboard.keyboard('{Escape}');

    // The next day, the board loaded yesterday still says what was overdue and due soon then.
    vi.setSystemTime(
      new Date(
        SEARCH_NOW.getFullYear(),
        SEARCH_NOW.getMonth(),
        SEARCH_NOW.getDate() + 1,
        9,
      ),
    );
    const second = await openSearch(keyboard);

    expect(
      within(second).getByRole('button', { name: 'Overdue 1' }),
    ).toBeInTheDocument();
    expect(
      within(second).getByRole('button', { name: 'Due soon 2' }),
    ).toBeInTheDocument();
    expect(boardRequests).toBe(0);
  });
});
