import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { installDesktopLayout } from '../../../../test/match-media';
import {
  buildContactList,
  buildContactListItem,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import { TWO_PANE_QUERY } from '../model/use-is-two-pane';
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

/** The search field, once the list has loaded. */
function searchField() {
  return screen.findByRole('searchbox', { name: 'Search contacts' });
}

describe('ContactsPage search', () => {
  beforeEach(() => {
    installDesktopLayout().setMatch(TWO_PANE_QUERY, true);
  });

  it('narrows the rows to the contacts whose name matches, ignoring case', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'MIA');

    expect(screen.getByRole('link', { name: 'Mia Laine' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aleksi Niemi' }),
    ).not.toBeInTheDocument();
  });

  it('matches the company of the application', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'arctic');

    expect(
      screen.getByRole('link', { name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Mia Laine' }),
    ).not.toBeInTheDocument();
  });

  it('matches the email', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'lumohealth.example');

    expect(screen.getByRole('link', { name: 'Mia Laine' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aleksi Niemi' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the subtitle counting the whole list', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'mia');

    expect(
      screen.getByText('2 people across 2 applications'),
    ).toBeInTheDocument();
  });

  it('announces the number of rows shown, politely', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'mia');

    expect(screen.getByText('1 contact shown')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('says no contact matches, with no detail panel, when nothing matches', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'zzz');

    expect(screen.getByText('No contacts match “zzz”')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('keeps the search in the URL as q, and removes it when the field is cleared', async () => {
    const user = userEvent.setup();
    const { router } = renderPage();
    const field = await searchField();

    await user.type(field, 'mia');
    expect(router.state.location.search).toBe('?q=mia');

    await user.clear(field);
    expect(router.state.location.search).toBe('');
  });

  it('reads the search from the URL when the page opens', async () => {
    renderPage(['/contacts?q=arctic']);

    expect(await searchField()).toHaveValue('arctic');
    expect(
      await screen.findByRole('link', { name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Mia Laine' }),
    ).not.toBeInTheDocument();
  });

  it('shows the first shown contact, and keeps the selected id in the URL, when the selected one is hidden', async () => {
    const user = userEvent.setup();
    const { router } = renderPage([`/contacts?contact=${ALEKSI_ID}`]);
    const field = await searchField();

    await user.type(field, 'mia');

    expect(router.state.location.search).toBe(`?q=mia&contact=${ALEKSI_ID}`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
  });

  it('keeps the search when a row is picked', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/contacts?q=e']);
    await screen.findByRole('link', { name: 'Mia Laine' });

    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));

    expect(router.state.location.search).toBe(`?q=e&contact=${MIA_ID}`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
    expect(await searchField()).toHaveValue('e');
  });

  it('goes back to the earlier search when Back is used after a pick', async () => {
    const user = userEvent.setup();
    const { router } = renderPage(['/contacts?q=e']);
    await screen.findByRole('link', { name: 'Mia Laine' });
    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await act(async () => {
      await router.navigate(-1);
    });

    expect(router.state.location.search).toBe('?q=e');
    expect(await searchField()).toHaveValue('e');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: 'Contacts' })).getAllByRole(
        'link',
      ),
    ).toHaveLength(2);
  });

  it('explains the no-match state with a hint and a Clear search button', async () => {
    const user = userEvent.setup();
    renderPage();
    const field = await searchField();

    await user.type(field, 'zzz');

    expect(screen.getByText('No contacts match “zzz”')).toBeInTheDocument();
    expect(
      screen.getByText('Check the spelling or clear the search.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Clear search' }),
    ).toBeInTheDocument();
  });

  it('clears the search from the no-match state, keeps the selected contact, and focuses the field', async () => {
    const user = userEvent.setup();
    const { router } = renderPage([`/contacts?contact=${ALEKSI_ID}`]);
    const field = await searchField();
    await user.type(field, 'zzz');
    await screen.findByText('No contacts match “zzz”');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(router.state.location.search).toBe(`?contact=${ALEKSI_ID}`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Contacts' })).toBeInTheDocument();
  });
});
