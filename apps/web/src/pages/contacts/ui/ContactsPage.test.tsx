import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import {
  buildContactList,
  buildContactListItem,
  CONTACT_LIST_URL,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { TWO_PANE_QUERY } from '../model/use-is-two-pane';
import { ContactsPage } from './ContactsPage';

const LUMO = '40000000-0000-4000-8000-0000000000b1';
const ARCTIC = '40000000-0000-4000-8000-0000000000b2';
const MIA_ID = '50000000-0000-4000-8000-0000000000a1';
const ALEKSI_ID = '50000000-0000-4000-8000-0000000000a2';
const SARA_ID = '50000000-0000-4000-8000-0000000000a3';
const SARA_SECOND_ID = '50000000-0000-4000-8000-0000000000a4';

const routes = [
  { path: '/contacts', Component: ContactsPage },
  { path: '/', element: <p>Board page</p> },
  { path: '/applications/:id', element: <p>Application page</p> },
];

const mia = buildContactListItem({
  id: MIA_ID,
  name: 'Mia Laine',
  email: 'mia.laine@lumohealth.example',
  phone: '+358 40 000 0101',
  profileUrl: 'https://www.linkedin.com/in/mia-laine',
  note: 'Prefers email.\nReplies within a day.',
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
  phone: null,
  profileUrl: null,
  note: null,
  application: {
    id: ARCTIC,
    company: 'Arctic Byte',
    role: 'Data Analyst',
    status: 'screening',
  },
});

function renderPage(
  items: ReturnType<typeof buildContactListItem>[],
  initialEntries: string[] = ['/contacts'],
) {
  server.use(contactsReturns(buildContactList(items)));
  return renderRoutes(routes, { initialEntries });
}

/** The data rows of the contacts table, without its header row. */
function dataRows() {
  return within(screen.getByRole('table', { name: 'Contacts' })).getAllByRole(
    'row',
  );
}

describe('ContactsPage', () => {
  beforeEach(() => {
    installDesktopLayout().setMatch(TWO_PANE_QUERY, true);
  });

  it('lists the contacts in name order, with the company, the role and the stage as text', async () => {
    renderPage([mia, aleksi]);

    await screen.findByRole('table', { name: 'Contacts' });
    const names = dataRows()
      .slice(1)
      .map((row) => within(row).getByRole('link').textContent);
    expect(names).toEqual(['Aleksi Niemi', 'Mia Laine']);
    const aleksiRow = screen.getByRole('row', { name: /Aleksi Niemi/ });
    expect(within(aleksiRow).getByText('Arctic Byte')).toBeInTheDocument();
    expect(within(aleksiRow).getByText('Data Analyst')).toBeInTheDocument();
    expect(within(aleksiRow).getByText('Screening')).toBeInTheDocument();
    const miaRow = screen.getByRole('row', { name: /Mia Laine/ });
    expect(within(miaRow).getByText('Interview')).toBeInTheDocument();
  });

  it('shows the subtitle with the number of people and of applications', async () => {
    renderPage([mia, aleksi]);

    expect(
      await screen.findByText('2 people across 2 applications'),
    ).toBeInTheDocument();
  });

  it('uses the singular forms for one person and one application', async () => {
    renderPage([mia]);

    expect(
      await screen.findByText('1 person across 1 application'),
    ).toBeInTheDocument();
  });

  it('lists a person linked to two applications once for each application', async () => {
    renderPage([
      buildContactListItem({
        id: SARA_ID,
        name: 'Sara Koski',
        application: { id: LUMO, company: 'Lumo Health', role: 'Engineer' },
      }),
      buildContactListItem({
        id: SARA_SECOND_ID,
        name: 'Sara Koski',
        application: { id: ARCTIC, company: 'Arctic Byte', role: 'QA' },
      }),
    ]);

    expect(
      await screen.findByText('2 people across 2 applications'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sara Koski' })).toHaveLength(2);
  });

  it('shows the first contact in the detail panel, and the selected row is marked', async () => {
    renderPage([mia, aleksi]);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aleksi Niemi' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Mia Laine' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('shows the detail of a row that is picked, and puts its id in the URL', async () => {
    const user = userEvent.setup();
    const { router } = renderPage([mia, aleksi]);
    await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' });

    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?contact=${MIA_ID}`);
    expect(screen.getByRole('link', { name: 'Mia Laine' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('opens the contact named in the URL', async () => {
    renderPage([mia, aleksi], [`/contacts?contact=${MIA_ID}`]);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
  });

  it('goes back to the list selection when Back is used after a pick', async () => {
    const user = userEvent.setup();
    const { router } = renderPage([mia, aleksi]);
    await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' });
    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));
    await screen.findByRole('heading', { level: 2, name: 'Mia Laine' });

    await act(async () => {
      await router.navigate(-1);
    });

    expect(router.state.location.search).toBe('');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
  });

  it('shows the first contact for an unknown id in two-pane mode, and leaves the URL as it is', async () => {
    const { router } = renderPage([mia, aleksi], ['/contacts?contact=missing']);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Aleksi Niemi' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?contact=missing');
  });

  it('shows no detail in one-pane mode until a contact is picked', async () => {
    const user = userEvent.setup();
    installMatchMedia();
    renderPage([mia, aleksi]);
    await screen.findByRole('table', { name: 'Contacts' });

    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Mia Laine' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeInTheDocument();
  });

  it('links the email and the phone, and shows the note as text', async () => {
    renderPage([mia], [`/contacts?contact=${MIA_ID}`]);

    expect(
      await screen.findByRole('link', { name: 'mia.laine@lumohealth.example' }),
    ).toHaveAttribute('href', 'mailto:mia.laine@lumohealth.example');
    expect(
      screen.getByRole('link', { name: '+358 40 000 0101' }),
    ).toHaveAttribute('href', 'tel:+358400000101');
    expect(screen.getByText(/Prefers email\./)).toBeInTheDocument();
  });

  it('opens the profile in a new tab with safe link attributes', async () => {
    renderPage([mia], [`/contacts?contact=${MIA_ID}`]);

    const profile = await screen.findByRole('link', {
      name: /www\.linkedin\.com\/in\/mia-laine/,
    });
    expect(profile).toHaveAttribute(
      'href',
      'https://www.linkedin.com/in/mia-laine',
    );
    expect(profile).toHaveAttribute('target', '_blank');
    expect(profile).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows an unsafe profile address as plain text, not as a link', async () => {
    renderPage(
      [
        buildContactListItem({
          id: SARA_ID,
          name: 'Sara Koski',
          profileUrl: 'javascript:alert(1)',
          application: { id: LUMO, company: 'Lumo Health', role: 'Engineer' },
        }),
      ],
      [`/contacts?contact=${SARA_ID}`],
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Sara Koski' }),
    ).toBeInTheDocument();
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /javascript/ }),
    ).not.toBeInTheDocument();
  });

  it('leaves out the fields that are not set', async () => {
    renderPage([aleksi], [`/contacts?contact=${ALEKSI_ID}`]);

    // The table has an "Application" header too, so the checks look inside the detail panel only.
    const panel = await screen.findByRole('complementary', {
      name: 'Aleksi Niemi',
    });
    expect(within(panel).queryByText('Email')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Phone')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Profile')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Note')).not.toBeInTheDocument();
    expect(within(panel).getByText('Application')).toBeInTheDocument();
  });

  it('links the application of the contact to its page', async () => {
    const user = userEvent.setup();
    renderPage([mia], [`/contacts?contact=${MIA_ID}`]);

    await user.click(
      await screen.findByRole('link', {
        name: 'Lumo Health, Software Engineer',
      }),
    );

    expect(await screen.findByText('Application page')).toBeInTheDocument();
  });

  it('shows the loading state until the list arrives', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(CONTACT_LIST_URL, async () => {
        await held;
        return HttpResponse.json(buildContactList([mia]));
      }),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });

    expect(screen.getByRole('status')).toHaveTextContent('Loading contacts…');

    release();
    expect(
      await screen.findByRole('table', { name: 'Contacts' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the load error with Try again, and loads the list again on Try again', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(CONTACT_LIST_URL, () => unavailableResponse(CONTACT_LIST_URL)),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your contacts',
    );
    server.use(contactsReturns(buildContactList([mia])));

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('table', { name: 'Contacts' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
  });

  it('keeps the error, the busy Try again and its focus while the retry runs, then moves focus to the heading', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(CONTACT_LIST_URL, () => unavailableResponse(CONTACT_LIST_URL)),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const retry = await screen.findByRole('button', { name: 'Try again' });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(CONTACT_LIST_URL, async () => {
        await held;
        return HttpResponse.json(buildContactList([mia]));
      }),
    );

    await user.click(retry);

    await waitFor(() => {
      expect(retry).toHaveAttribute('aria-busy', 'true');
    });
    expect(retry).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your contacts',
    );

    release();

    expect(
      await screen.findByRole('table', { name: 'Contacts' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Contacts' }),
    ).toHaveFocus();
  });

  it('keeps the error with Try again focused when the retry fails again', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(CONTACT_LIST_URL, () => unavailableResponse(CONTACT_LIST_URL)),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const retry = await screen.findByRole('button', { name: 'Try again' });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(CONTACT_LIST_URL, async () => {
        await held;
        return unavailableResponse(CONTACT_LIST_URL);
      }),
    );

    await user.click(retry);
    await waitFor(() => {
      expect(retry).toHaveAttribute('aria-busy', 'true');
    });
    release();

    await waitFor(() => {
      expect(retry).not.toHaveAttribute('aria-busy');
    });
    expect(retry).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your contacts',
    );
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Contacts' }),
    ).toBeInTheDocument();
  });

  it('shows the empty state with a link to the board when there are no contacts', async () => {
    renderPage([]);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'No contacts yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Contacts you add to an application appear here.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to board' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('leaves out the subtitle and the search field while there are no contacts', async () => {
    renderPage([]);

    await screen.findByRole('heading', { level: 2, name: 'No contacts yet' });
    expect(screen.queryByText(/people across/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('searchbox', { name: 'Search contacts' }),
    ).not.toBeInTheDocument();
  });
});
