import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
  type BoardFixture,
} from '../../../../test/msw/handlers/board';
import {
  buildContactList,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ContactsPage } from './ContactsPage';

const ACME_ID = '60000000-0000-4000-8000-0000000000a1';
const ARCTIC_ID = '60000000-0000-4000-8000-0000000000a2';

const routes = [
  { path: '/contacts', Component: ContactsPage },
  { path: '/', element: <p>Board page</p> },
  { path: '/applications/new', element: <p>New application page</p> },
  { path: '/applications/:id', element: <p>Application page</p> },
];

const acme = buildBoardCard({
  id: ACME_ID,
  company: 'Acme Corp',
  role: 'Backend Developer',
});
const arctic = buildBoardCard({
  id: ARCTIC_ID,
  company: 'Arctic Byte',
  role: 'Data Analyst',
  contactCount: 20,
});

/** Renders the contacts page with the given board and an empty contact list. */
function renderContactsPage(board: BoardFixture) {
  server.use(boardReturns(board), contactsReturns(buildContactList([])));
  return renderRoutes(routes, { initialEntries: ['/contacts'] });
}

/** Opens the dialog from the header button and returns it. */
async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add contact' }));
  return screen.findByRole('dialog', { name: 'Choose an application' });
}

describe('AddContactDialog', () => {
  beforeEach(() => {
    installDesktopLayout();
  });

  it('opens from the header, with focus in the search field', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ applied: [acme] }));

    const dialog = await openDialog(user);

    expect(
      within(dialog).getByText('Contacts are added on the application page.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('searchbox', { name: 'Search applications' }),
    ).toHaveFocus();
  });

  it('lists each application with its company, role and stage, as a link to its page', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ applied: [acme] }));

    const dialog = await openDialog(user);
    const link = await within(dialog).findByRole('link', {
      name: /Acme Corp/,
    });

    expect(link).toHaveAttribute('href', `/applications/${ACME_ID}`);
    expect(within(link).getByText('Backend Developer')).toBeInTheDocument();
    expect(within(link).getByText('Applied')).toBeInTheDocument();
  });

  it('opens the application page when an application is picked, and closes the dialog', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ applied: [acme] }));
    const dialog = await openDialog(user);

    await user.click(
      await within(dialog).findByRole('link', { name: /Acme Corp/ }),
    );

    expect(await screen.findByText('Application page')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('narrows the applications by the text, as the board does, and says when none match', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ applied: [acme], interview: [arctic] }));
    const dialog = await openDialog(user);
    const field = within(dialog).getByRole('searchbox', {
      name: 'Search applications',
    });
    await within(dialog).findByRole('link', { name: /Arctic Byte/ });

    await user.type(field, 'arctic');

    expect(
      within(dialog).queryByRole('link', { name: /Acme Corp/ }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: /Arctic Byte/ }),
    ).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'zzz');

    expect(
      within(dialog).getByText('No applications match “zzz”'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a loading state until the applications arrive', async () => {
    const user = userEvent.setup();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await held;
        return HttpResponse.json(buildBoard({ applied: [acme] }));
      }),
      contactsReturns(buildContactList([])),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const dialog = await openDialog(user);

    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Loading applications…',
    );

    release();
    expect(
      await within(dialog).findByRole('link', { name: /Acme Corp/ }),
    ).toBeInTheDocument();
  });

  it('shows the load failure with Try again, which loads the applications again', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
      contactsReturns(buildContactList([])),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const dialog = await openDialog(user);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'We could not load your applications',
    );
    server.use(boardReturns(buildBoard({ applied: [acme] })));

    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));

    expect(
      await within(dialog).findByRole('link', { name: /Acme Corp/ }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the error and the busy Try again while a retry runs, and moves focus to the search field inside the dialog when the applications arrive', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
      contactsReturns(buildContactList([])),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const dialog = await openDialog(user);
    const retry = await within(dialog).findByRole('button', {
      name: 'Try again',
    });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await held;
        return HttpResponse.json(buildBoard({ applied: [acme] }));
      }),
    );

    await user.click(retry);

    await waitFor(() => {
      expect(retry).toHaveAttribute('aria-busy', 'true');
    });
    expect(retry).toHaveFocus();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'We could not load your applications',
    );

    release();

    expect(
      await within(dialog).findByRole('link', { name: /Acme Corp/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('searchbox', { name: 'Search applications' }),
    ).toHaveFocus();
  });

  it('keeps the error with Try again focused inside the dialog when the retry fails again', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
      contactsReturns(buildContactList([])),
    );
    renderRoutes(routes, { initialEntries: ['/contacts'] });
    const dialog = await openDialog(user);
    const retry = await within(dialog).findByRole('button', {
      name: 'Try again',
    });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await held;
        return unavailableResponse(BOARD_URL);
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
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'We could not load your applications',
    );
  });

  it('says there are no applications yet, with a link to add one', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard());

    const dialog = await openDialog(user);

    expect(
      await within(dialog).findByText('No applications yet'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Add application' }),
    ).toHaveAttribute('href', '/applications/new');
  });

  it('shows an application at the contact limit as full, with the reason, and still links it', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ interview: [arctic] }));

    const dialog = await openDialog(user);
    const link = await within(dialog).findByRole('link', {
      name: /Arctic Byte/,
    });

    expect(
      within(link).getByText(
        'Full: 20 of 20 contacts. Remove one on the application page first.',
      ),
    ).toBeInTheDocument();
    expect(link).toHaveAttribute('href', `/applications/${ARCTIC_ID}`);
  });

  it('closes on Escape and gives focus back to the Add contact button', async () => {
    const user = userEvent.setup();
    renderContactsPage(buildBoard({ applied: [acme] }));
    await openDialog(user);

    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('dialog', { name: 'Choose an application' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add contact' })).toHaveFocus();
  });

  it('is in the header while the contact list is empty', async () => {
    renderContactsPage(buildBoard({ applied: [acme] }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'No contacts yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add contact' }),
    ).toBeInTheDocument();
  });

  it('is in the header of the list on a narrow screen', async () => {
    installMatchMedia();
    renderContactsPage(buildBoard({ applied: [acme] }));

    expect(
      await screen.findByRole('button', { name: 'Add contact' }),
    ).toBeInTheDocument();
  });
});
