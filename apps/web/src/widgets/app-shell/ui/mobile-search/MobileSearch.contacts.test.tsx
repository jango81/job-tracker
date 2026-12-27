import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { createElement } from 'react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { problemResponse } from '../../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
} from '../../../../../test/msw/handlers/board';
import {
  buildContactList,
  buildContactListItem,
  CONTACT_LIST_URL,
  contactsReturns,
} from '../../../../../test/msw/handlers/contacts';
import { server } from '../../../../../test/msw/server';
import { renderRoutes } from '../../../../../test/render';
import { MobileSearchPage } from '../../../../../test/mobile-search-page';
import {
  buildSearchBoard,
  openSearch,
  renderMobileSearch,
  SEARCH_USER_ID,
  SEARCH_NOW,
} from '../../../../../test/mobile-search';

import { MobileSearch } from './MobileSearch';

const MIA_ID = '50000000-0000-4000-8000-0000000000a1';
const SARA_ID = '50000000-0000-4000-8000-0000000000a2';

/** The search field name of the layer. */
const FIELD_NAME = 'Search applications and contacts';

/** Two contacts: Mia at the Lumo application, Sara at the Nimbus one. */
function buildContacts(lumoId: string, nimbusId: string) {
  const mia = buildContactListItem({
    id: MIA_ID,
    name: 'Mia Laine',
    email: 'mia.laine@lumohealth.example',
    application: {
      id: lumoId,
      company: 'Lumo Health',
      role: 'Software Engineer',
      status: 'screening',
    },
  });
  const sara = buildContactListItem({
    id: SARA_ID,
    name: 'Sara Koski',
    email: null,
    application: {
      id: nimbusId,
      company: 'Nimbus Labs',
      role: 'Data Analyst',
      status: 'interview',
    },
  });
  return { mia, sara };
}

function renderSearch() {
  return renderMobileSearch({ Search: MobileSearch });
}

/** Opens the search over the sample board and the sample contacts, and returns its field. */
async function openWithData(user: UserEvent) {
  const { board, cards } = buildSearchBoard();
  const { mia, sara } = buildContacts(cards.lumo.id, cards.nimbus.id);
  server.use(
    boardReturns(board),
    contactsReturns(buildContactList([mia, sara])),
  );
  renderSearch();
  const dialog = await openSearch(user);
  const field = within(dialog).getByRole('searchbox', { name: FIELD_NAME });
  return { dialog, field };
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

describe('scope switch', () => {
  it('shows the three options with no counts while the search is idle', async () => {
    const user = userEvent.setup();
    const { dialog } = await openWithData(user);

    const group = within(dialog).getByRole('group', { name: 'Search in' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['All', 'Applications', 'Contacts']);
    expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('counts the applications and the contacts that match, and the total', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);

    await user.type(field, 'lumo');

    expect(
      await within(dialog).findByRole('button', { name: 'All 2' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Applications 1' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Contacts 1' }),
    ).toBeInTheDocument();
  });

  it('shows only the contacts when Contacts is picked, and keeps the counts of the whole search', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.type(field, 'lumo');

    await user.click(
      await within(dialog).findByRole('button', { name: 'Contacts 1' }),
    );

    expect(
      within(dialog).getByRole('button', { name: 'Contacts 1' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(dialog).getByRole('button', { name: 'All 2' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Contacts · 1' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Applications ·/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Software Engineer/ }),
    ).not.toBeInTheDocument();
  });

  it('shows only the applications when Applications is picked', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.type(field, 'lumo');

    await user.click(
      await within(dialog).findByRole('button', { name: 'Applications 1' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Contacts ·/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Mia Laine/ }),
    ).not.toBeInTheDocument();
  });
});

describe('contact results', () => {
  it('lists the matching contacts under their own heading, each linked to the contact page', async () => {
    const user = userEvent.setup();
    const { field } = await openWithData(user);

    await user.type(field, 'mia');

    expect(
      await screen.findByRole('heading', { name: 'Contacts · 1' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mia Laine/ })).toHaveAttribute(
      'href',
      `/contacts?contact=${MIA_ID}`,
    );
  });

  it('matches the email and the company of the application', async () => {
    const user = userEvent.setup();
    const { field } = await openWithData(user);

    await user.type(field, 'lumohealth.example');

    expect(
      await screen.findByRole('link', { name: /Mia Laine/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Sara Koski/ }),
    ).not.toBeInTheDocument();
  });

  it('marks the matched text in the name and the company of a contact', async () => {
    const user = userEvent.setup();
    const { field } = await openWithData(user);

    // The text reads across the name and the company, as it does over the applications.
    await user.type(field, 'laine lumo');

    const link = await screen.findByRole('link', { name: /Mia Laine/ });
    expect(
      within(link).getByText('Laine', { selector: 'mark' }),
    ).toBeInTheDocument();
    expect(
      within(link).getByText('Lumo', { selector: 'mark' }),
    ).toBeInTheDocument();
  });

  it('announces the applications and the contacts found together', async () => {
    const user = userEvent.setup();
    const { field } = await openWithData(user);

    await user.type(field, 'lumo');

    expect(
      await screen.findByText('1 application and 1 contact found'),
    ).toHaveAttribute('aria-live', 'polite');
  });

  it('says no application or contact matches when neither does', async () => {
    const user = userEvent.setup();
    const { field } = await openWithData(user);

    await user.type(field, 'zzz');

    expect(await screen.findByText('No results for “zzz”')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Contacts ·/ }),
    ).not.toBeInTheDocument();
  });
  it('follows a picked contact result while the contacts page shows another contact, and Back returns to that one', async () => {
    const user = userEvent.setup();
    const { board, cards } = buildSearchBoard();
    const { mia, sara } = buildContacts(cards.lumo.id, cards.nimbus.id);
    server.use(
      boardReturns(board),
      contactsReturns(buildContactList([mia, sara])),
    );
    const { router } = renderRoutes(
      [
        {
          element: createElement(MobileSearchPage, {
            userId: SEARCH_USER_ID,
            Search: MobileSearch,
          }),
          children: [
            {
              path: '/contacts',
              element: createElement('p', null, 'Contacts page'),
            },
          ],
        },
      ],
      { initialEntries: [`/contacts?contact=${MIA_ID}`] },
    );
    const dialog = await openSearch(user);
    await user.type(
      within(dialog).getByRole('searchbox', { name: FIELD_NAME }),
      'sara',
    );

    await user.click(
      await within(dialog).findByRole('link', { name: /Sara Koski/ }),
    );

    await waitFor(() => {
      expect(router.state.location.search).toBe(`?contact=${SARA_ID}`);
    });
    expect(router.state.location.pathname).toBe('/contacts');

    await act(async () => {
      await router.navigate(-1);
    });

    expect(router.state.location.search).toBe(`?contact=${MIA_ID}`);
  });
});

describe('quick filter', () => {
  it('shows no contact while a quick filter is picked, so the text matches applications only', async () => {
    const user = userEvent.setup();
    const { dialog, field } = await openWithData(user);
    await user.click(within(dialog).getByRole('button', { name: 'Overdue 1' }));

    // "Mia Laine" is a contact only: with the Overdue filter it must not show.
    await user.type(field, 'laine');

    expect(
      await screen.findByText('No results for “laine”'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Mia Laine/ }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Contacts 0' }),
    ).toBeInTheDocument();
  });
});

describe('contacts load', () => {
  it('shows a failed contacts load as its own message, and keeps the applications', async () => {
    const user = userEvent.setup();
    const { board } = buildSearchBoard();
    server.use(
      boardReturns(board),
      http.get(CONTACT_LIST_URL, () =>
        problemResponse(500, 'internal-error', CONTACT_LIST_URL),
      ),
    );
    renderSearch();
    const dialog = await openSearch(user);
    const field = within(dialog).getByRole('searchbox', { name: FIELD_NAME });

    await user.type(field, 'lumo');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your contacts.',
    );
    expect(
      screen.getByRole('heading', { name: 'Applications · 1' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Lumo Health/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();
  });

  it('shows a loading message for the contacts while the applications are already shown', async () => {
    const user = userEvent.setup();
    const { board, cards } = buildSearchBoard();
    const { mia } = buildContacts(cards.lumo.id, cards.nimbus.id);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      boardReturns(board),
      http.get(CONTACT_LIST_URL, async () => {
        await gate;
        return HttpResponse.json(buildContactList([mia]));
      }),
    );
    renderSearch();
    const dialog = await openSearch(user);
    const field = within(dialog).getByRole('searchbox', { name: FIELD_NAME });

    await user.type(field, 'lumo');

    expect(
      await screen.findByRole('link', { name: /Lumo Health/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading your contacts…',
    );
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();

    await act(async () => {
      release();
    });

    expect(
      await screen.findByRole('link', { name: /Mia Laine/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('requests the contacts only once the search is open', async () => {
    const user = userEvent.setup();
    const { board, cards } = buildSearchBoard();
    const { mia } = buildContacts(cards.lumo.id, cards.nimbus.id);
    let contactRequests = 0;
    server.use(
      boardReturns(board),
      contactsReturns(buildContactList([mia]), () => {
        contactRequests += 1;
      }),
    );
    renderSearch();

    expect(contactRequests).toBe(0);

    await openSearch(user);

    await waitFor(() => expect(contactRequests).toBe(1));
  });

  it('does not request the contacts while the search is closed', () => {
    let contactRequests = 0;
    server.use(
      contactsReturns(buildContactList([]), () => {
        contactRequests += 1;
      }),
    );

    renderSearch();

    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(contactRequests).toBe(0);
  });
});

describe('messages of the scopes', () => {
  it('shows no no-results text while idle, even when the switch shows contacts only and the board is loading', async () => {
    const user = userEvent.setup();
    const { board, cards } = buildSearchBoard();
    const { mia, sara } = buildContacts(cards.lumo.id, cards.nimbus.id);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await gate;
        return HttpResponse.json(board);
      }),
      contactsReturns(buildContactList([mia, sara])),
    );
    renderSearch();
    const dialog = await openSearch(user);

    await user.click(within(dialog).getByRole('button', { name: 'Contacts' }));

    expect(
      screen.queryByText('No applications match this filter'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();

    await act(async () => {
      release();
    });
  });

  it('says quick filters apply to applications only, visibly and in the announcement, when the scope is Contacts', async () => {
    const user = userEvent.setup();
    const { dialog, field } = await openWithData(user);
    await user.click(
      within(dialog).getByRole('button', { name: 'Due soon 2' }),
    );
    // Lumo Health is due soon and matches: it must not be called "no match".
    await user.type(field, 'lumo');
    await user.click(
      await within(dialog).findByRole('button', { name: 'Contacts 0' }),
    );

    const notices = await screen.findAllByText(
      'Quick filters apply to applications only.',
    );
    expect(notices).toHaveLength(2);
    expect(notices.map((node) => node.getAttribute('aria-live'))).toContain(
      'polite',
    );
    expect(
      screen.queryByText('No applications match this filter'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();
  });

  it('announces contacts only when the scope is Contacts', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.type(field, 'polar');
    // Polar Payments matches as an application, but no contact does.
    await user.click(
      await within(dialog).findByRole('button', { name: 'Contacts 0' }),
    );

    expect(await screen.findByText('No contacts match')).toHaveAttribute(
      'aria-live',
      'polite',
    );
    expect(
      screen.queryByText('No applications or contacts match'),
    ).not.toBeInTheDocument();
  });

  it('announces the contacts found, not the applications, when the scope is Contacts', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.type(field, 'a');
    await user.click(
      await within(dialog).findByRole('button', { name: 'Contacts 2' }),
    );

    expect(await screen.findByText('2 contacts found')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });
});

describe('no-results text of the scopes', () => {
  it('hints at a company or a role, and says no application matches, with Applications picked and a text only a contact has', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.click(
      within(dialog).getByRole('button', { name: 'Applications' }),
    );

    await user.type(field, 'mia');

    expect(
      await screen.findByText('No applications match “mia”'),
    ).toBeInTheDocument();
    expect(screen.getByText('Try a company or a role.')).toBeInTheDocument();
    expect(screen.queryByText(/contact’s name/)).not.toBeInTheDocument();
  });

  it('says no contact matches, and hints at the contact fields, with Contacts picked and no match', async () => {
    const user = userEvent.setup();
    const { field, dialog } = await openWithData(user);
    await user.click(within(dialog).getByRole('button', { name: 'Contacts' }));

    await user.type(field, 'zzz');

    expect(
      await screen.findByText('No contacts match “zzz”'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Try a contact’s name, company or email.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No results for/)).not.toBeInTheDocument();
  });
});

describe('contact order', () => {
  it('lists the contacts in name order, as the contacts page does', async () => {
    const user = userEvent.setup();
    const { board, cards } = buildSearchBoard();
    const { mia, sara } = buildContacts(cards.lumo.id, cards.nimbus.id);
    // The API sends the newer contact first; the layer must still list by name.
    server.use(
      boardReturns(board),
      contactsReturns(buildContactList([sara, mia])),
    );
    renderSearch();
    const dialog = await openSearch(user);

    await user.type(
      within(dialog).getByRole('searchbox', { name: FIELD_NAME }),
      'a',
    );

    const names = await screen.findAllByRole('link', {
      name: /Mia Laine|Sara Koski/,
    });
    expect(
      names.map((link) =>
        /Mia Laine/.test(link.textContent ?? '') ? 'Mia' : 'Sara',
      ),
    ).toEqual(['Mia', 'Sara']);
  });
});
