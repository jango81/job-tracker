import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DESKTOP_QUERY } from '@/shared/lib';
import { TWO_PANE_QUERY } from '../model/use-is-two-pane';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import {
  buildContactList,
  buildContactListItem,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import { ContactsPage } from './ContactsPage';

const LUMO = '40000000-0000-4000-8000-0000000000b1';
const ARCTIC = '40000000-0000-4000-8000-0000000000b2';
const MIA_ID = '50000000-0000-4000-8000-0000000000a1';
const ALEKSI_ID = '50000000-0000-4000-8000-0000000000a2';

const routes = [
  { path: '/contacts', Component: ContactsPage },
  { path: '/', element: <p>Board page</p> },
  { path: '/applications/:id', element: <p>Application page</p> },
];

const mia = buildContactListItem({
  id: MIA_ID,
  name: 'Mia Laine',
  email: 'mia.laine@lumohealth.example',
  application: {
    id: LUMO,
    company: 'Lumo Health',
    role: 'Software Engineer',
    status: 'interview',
  },
});

const aleksi = buildContactListItem({
  id: ALEKSI_ID,
  name: 'Aleksi Niemi',
  email: null,
  application: {
    id: ARCTIC,
    company: 'Arctic Byte',
    role: 'Data Analyst',
    status: 'screening',
  },
});

function renderPage(initialEntries: string[] = ['/contacts']) {
  server.use(contactsReturns(buildContactList([mia, aleksi])));
  return renderRoutes(routes, { initialEntries });
}

/** The contacts table, once the list is on screen. */
function table() {
  return screen.findByRole('table', { name: 'Contacts' });
}

describe('ContactsPage in one-pane mode', () => {
  let media: ReturnType<typeof installMatchMedia>;

  beforeEach(() => {
    // The default stub is the mobile layout: no desktop query matches.
    media = installMatchMedia();
  });

  it('shows the contact named in the URL alone, without the list or the search', async () => {
    renderPage([`/contacts?contact=${MIA_ID}`]);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('table', { name: 'Contacts' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('searchbox', { name: 'Search contacts' }),
    ).not.toBeInTheDocument();
  });

  it('shows the list for a contact id that is not in the list', async () => {
    renderPage(['/contacts?contact=missing']);

    expect(await table()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('replaces the list with the picked contact, and moves focus to its name', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toHaveFocus();
    expect(
      screen.queryByRole('table', { name: 'Contacts' }),
    ).not.toBeInTheDocument();
  });

  it('returns to the list with the search kept, through the back control, without a new history entry', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/contacts?q=e']);
    await table();
    const listKey = router.state.location.key;
    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await user.click(screen.getByRole('button', { name: 'Contacts' }));

    expect(await table()).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=e');
    expect(router.state.location.key).toBe(listKey);
    expect(
      screen.getByRole('searchbox', { name: 'Search contacts' }),
    ).toHaveValue('e');
    expect(screen.getByRole('link', { name: 'Mia Laine' })).toHaveFocus();
  });

  it('returns to the list with browser Back, with the search kept and focus on the row it came from', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/contacts?q=e']);
    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await act(async () => {
      await router.navigate(-1);
    });

    expect(await table()).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=e');
    expect(screen.getByRole('link', { name: 'Mia Laine' })).toHaveFocus();
  });

  it('keeps the page when the detail was opened by a link: the back control replaces its entry', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/', `/contacts?contact=${MIA_ID}&q=e`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await user.click(screen.getByRole('button', { name: 'Contacts' }));

    expect(await table()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/contacts');
    expect(router.state.location.search).toBe('?q=e');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByText('Board page')).not.toBeInTheDocument();

    // The entry before the detail is still the board: the control did not push a second entry.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByText('Board page')).toBeInTheDocument();
  });

  it('keeps the selection and the search when the screen is resized across 1249px', async () => {
    const { router } = renderPage([`/contacts?q=e&contact=${MIA_ID}`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    act(() => {
      media.setMatch(TWO_PANE_QUERY, true);
    });

    expect(await table()).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('searchbox', { name: 'Search contacts' }),
    ).toHaveValue('e');
    expect(router.state.location.search).toBe(`?q=e&contact=${MIA_ID}`);
  });

  it('keeps focus in the search field when the rows come back after a no-match, and does not focus the row again', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });
    await user.click(screen.getByRole('button', { name: 'Contacts' }));
    await table();
    const field = screen.getByRole('searchbox', { name: 'Search contacts' });

    await user.type(field, 'miaq');
    expect(
      await screen.findByText('No contacts match “miaq”'),
    ).toBeInTheDocument();
    await user.type(field, '{Backspace}');

    expect(await table()).toBeInTheDocument();
    expect(field).toHaveValue('mia');
    expect(field).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Mia Laine' })).not.toHaveFocus();
  });

  it('keeps the typed text and the field focus after a resize to two-pane and back, when a detail was open before the resize', async () => {
    const user = userEvent.setup();
    renderPage([`/contacts?contact=${MIA_ID}`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });
    act(() => {
      media.setMatch(TWO_PANE_QUERY, true);
    });
    const desktopField = await screen.findByRole('searchbox', {
      name: 'Search contacts',
    });
    await user.type(desktopField, 'sara');
    expect(
      await screen.findByText('No contacts match “sara”'),
    ).toBeInTheDocument();

    act(() => {
      media.setMatch(TWO_PANE_QUERY, false);
    });
    const field = await screen.findByRole('searchbox', {
      name: 'Search contacts',
    });
    expect(field).toHaveFocus();
    await user.keyboard('xy');

    expect(field).toHaveValue('saraxy');
    expect(field).toHaveFocus();
  });

  it('does not move focus to the row when the list mounts again on a resize from two-pane', async () => {
    const { router } = renderPage([`/contacts?contact=${MIA_ID}`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    act(() => {
      media.setMatch(TWO_PANE_QUERY, true);
    });
    await table();
    await act(async () => {
      await router.navigate('/contacts');
    });
    act(() => {
      media.setMatch(TWO_PANE_QUERY, false);
    });

    expect(await table()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mia Laine' })).not.toHaveFocus();
  });

  it('drops the contact from the URL when the search is cleared in one-pane mode, so the list stays', async () => {
    const user = userEvent.setup();
    const { router } = renderPage([`/contacts?q=zzz&contact=${MIA_ID}`]);
    const field = await screen.findByRole('searchbox', {
      name: 'Search contacts',
    });

    await user.clear(field);

    expect(await table()).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Mia Laine' })).not.toHaveFocus();
  });

  it('does not move focus to a row left for a detail when the rows come back after a no-match, Back included', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/contacts?q=zzz']);
    await screen.findByText('No contacts match “zzz”');
    await act(async () => {
      await router.navigate(`/contacts?contact=${MIA_ID}`);
    });
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });
    await act(async () => {
      await router.navigate(-1);
    });
    await screen.findByText('No contacts match “zzz”');
    const field = screen.getByRole('searchbox', { name: 'Search contacts' });

    await user.clear(field);

    expect(await table()).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Mia Laine' })).not.toHaveFocus();
  });

  it('moves focus to the page heading when the contact of an open one-pane detail is gone after a refetch', async () => {
    const { queryClient } = renderPage([`/contacts?contact=${MIA_ID}`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });
    server.use(contactsReturns(buildContactList([aleksi])));

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['contacts'] });
    });

    expect(await table()).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Contacts' }),
    ).toHaveFocus();
  });

  it('replaces the entry with the list when a detail picked in two-pane mode is shown in one-pane mode', async () => {
    const user = userEvent.setup();
    media.setMatch(TWO_PANE_QUERY, true);
    const { router } = renderPage();
    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));
    await user.click(screen.getByRole('link', { name: 'Aleksi Niemi' }));
    expect(router.state.location.search).toBe(`?contact=${ALEKSI_ID}`);

    act(() => {
      media.setMatch(TWO_PANE_QUERY, false);
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Contacts' }));

    expect(await table()).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });
});

describe('ContactsPage with the sidebar shown, one pane', () => {
  // The desktop breakpoint of the app shell matches, but the page is below its two-pane breakpoint.
  beforeEach(() => {
    installDesktopLayout();
  });

  it('shows the list alone, with no detail, when no contact is in the URL', async () => {
    const { router } = renderPage();

    expect(await table()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('replaces the list with the picked contact, and moves focus to its name', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toHaveFocus();
    expect(
      screen.queryByRole('table', { name: 'Contacts' }),
    ).not.toBeInTheDocument();
  });

  it('returns from the detail to the list through the back control, with focus on the row', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await user.click(screen.getByRole('button', { name: 'Contacts' }));

    expect(await table()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mia Laine' })).toHaveFocus();
  });

  it('keeps the detail alone when the screen is resized across 768px', async () => {
    // Starts from the mobile stub, with a contact open in the URL; then the app shell's breakpoint matches.
    const media = installMatchMedia();
    renderPage([`/contacts?contact=${MIA_ID}`]);
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('table', { name: 'Contacts' }),
    ).not.toBeInTheDocument();
  });
});
