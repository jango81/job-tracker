import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  applicationKeys,
  applicationWriteKeys,
  type ApplicationDetail,
  type UpdateRecruiterContactBody,
  type Board,
  type CreateRecruiterContactBody,
  type RecruiterContact,
} from '@/entities/application';
import {
  APPLICATION_URL,
  buildApplication,
  buildContact,
  CONTACT_URL,
  CONTACTS_URL,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { Outlet } from 'react-router';
import { renderRoutes } from '../../../../test/render';
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '3b9d6e1a-7c2f-4d8e-9a10-5f4e3d2c1b0a';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;
const CONTACTS_PATH = `/api/v1/applications/${APPLICATION_ID}/contacts`;

/** The contacts the server holds; a `POST` adds the contact it was sent. */
let serverContacts: RecruiterContact[];
/** The bodies of the `POST` requests, in order. */
let bodies: CreateRecruiterContactBody[];
/** The bodies of the `PATCH` requests of one contact, in order, with the contact id. */
let patches: { id: string; body: UpdateRecruiterContactBody }[];
/** The ids of the contacts whose `DELETE` succeeded on the server, in order. */
let deletes: string[];

/** Replaces the contacts the server holds, as another session of the same user would. */
function setServerContacts(contacts: RecruiterContact[]) {
  serverContacts = contacts;
}

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** Serves the application with its contacts; `POST` saves what it is sent, after `hold` when given. */
function serveDetail({
  contacts = [],
  hold,
}: { contacts?: RecruiterContact[]; hold?: Promise<void> } = {}) {
  serverContacts = [...contacts];
  bodies = [];
  patches = [];
  deletes = [];
  server.use(
    http.get(APPLICATION_URL, () =>
      HttpResponse.json({
        ...buildApplication({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          role: 'Software Engineer',
          status: 'interview',
        }),
        contacts: serverContacts,
      }),
    ),
    http.post(CONTACTS_URL, async ({ request }) => {
      const body = (await request.json()) as CreateRecruiterContactBody;
      bodies.push(body);
      if (hold !== undefined) await hold;
      const contact = buildContact({
        ...body,
        createdAt: '2026-11-08T09:00:00.000Z',
      });
      serverContacts = [...serverContacts, contact];
      return HttpResponse.json(contact, { status: 201 });
    }),
    http.patch(CONTACT_URL, async ({ request, params }) => {
      const id = String(params.contactId);
      const body = (await request.json()) as UpdateRecruiterContactBody;
      patches.push({ id, body });
      const current = serverContacts.find((contact) => contact.id === id);
      if (current === undefined) {
        return problemResponse(
          404,
          'resource-not-found',
          new URL(request.url).pathname,
        );
      }
      const updated = {
        ...current,
        ...body,
        updatedAt: '2026-11-08T10:00:00.000Z',
      };
      serverContacts = serverContacts.map((contact) =>
        contact.id === id ? updated : contact,
      );
      return HttpResponse.json(updated);
    }),
    http.delete(CONTACT_URL, ({ params }) => {
      const id = String(params.contactId);
      deletes.push(id);
      serverContacts = serverContacts.filter((contact) => contact.id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
    historyReturns([]),
  );
}

function renderPage(board?: ReturnType<typeof buildBoard>) {
  return renderRoutes(
    [{ path: '/applications/:id', element: <ApplicationDetailPage /> }],
    {
      initialEntries: [DETAIL_PATH],
      seed: (queryClient) => {
        if (board) queryClient.setQueryData(applicationKeys.board(), board);
      },
    },
  );
}

function contactsCard() {
  return screen.getByRole('region', { name: /Recruiter contacts/ });
}

function addButton() {
  return within(contactsCard()).getByRole('button', { name: 'Add contact' });
}

/** Opens the form and waits for it; the form is named "New contact". */
async function openForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Add contact' }));
  return screen.findByRole('form', { name: 'New contact' });
}

/** The contact count of one card on the cached board. */
function boardCardCount(
  queryClient: QueryClient,
  id: string,
): number | undefined {
  return queryClient
    .getQueryData<Board>(applicationKeys.board())
    ?.columns.flatMap((column) => column.cards)
    .find((card) => card.id === id)?.contactCount;
}

function field(form: HTMLElement, name: string) {
  return within(form).getByRole('textbox', { name });
}

describe('adding a recruiter contact', () => {
  it('saves a contact with every field, shows it, announces it, and moves focus back to Add', async () => {
    const user = userEvent.setup();
    serveDetail();
    const { queryClient } = renderPage(
      buildBoard({
        applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: 0 })],
      }),
    );
    const form = await openForm(user);
    expect(field(form, 'Name')).toHaveFocus();

    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.type(field(form, 'Email'), 'jane.recruiter@example.com');
    await user.type(field(form, 'Phone'), '+358 40 123 45 67');
    await user.type(
      field(form, 'Profile link'),
      'https://www.linkedin.com/in/jane',
    );
    await user.type(
      within(form).getByRole('textbox', { name: 'Note' }),
      'Prefers mornings.',
    );
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(bodies).toEqual([
      {
        name: 'Jane Recruiter',
        email: 'jane.recruiter@example.com',
        phone: '+358 40 123 45 67',
        profileUrl: 'https://www.linkedin.com/in/jane',
        note: 'Prefers mornings.',
      },
    ]);
    expect(
      await within(contactsCard()).findByRole('heading', {
        name: 'Recruiter contacts · 1',
      }),
    ).toBeInTheDocument();
    expect(
      within(contactsCard()).getByRole('link', {
        name: 'jane.recruiter@example.com',
      }),
    ).toBeInTheDocument();
    expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    expect(addButton()).toHaveFocus();
    await waitFor(() =>
      expect(boardCardCount(queryClient, APPLICATION_ID)).toBe(1),
    );
  });

  it('sends only the name when the other fields are blank, and shows the contact with its name alone', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    const form = await openForm(user);

    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(bodies).toEqual([
      {
        name: 'Jane Recruiter',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      },
    ]);
    const row = await within(contactsCard()).findByText('Jane Recruiter');
    expect(row.closest('li')).not.toBeNull();
    expect(within(contactsCard()).queryByRole('link')).not.toBeInTheDocument();
  });

  it('stays open and busy while the save runs: Cancel does nothing and Escape does not close it', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ hold: hold.opened });
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    const cancel = within(form).getByRole('button', { name: 'Cancel' });
    await waitFor(() =>
      expect(cancel).toHaveAttribute('aria-disabled', 'true'),
    );
    await user.click(cancel);
    await user.keyboard('{Escape}');
    expect(
      screen.getByRole('form', { name: 'New contact' }),
    ).toBeInTheDocument();
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');

    hold.open();
    expect(
      await within(contactsCard()).findByRole('heading', {
        name: 'Recruiter contacts · 1',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
  });

  it('shows the name error after an empty submit, focuses the name, and sends nothing', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    const form = await openForm(user);

    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(await within(form).findByText('Enter a name.')).toBeInTheDocument();
    expect(field(form, 'Name')).toHaveFocus();
    expect(field(form, 'Name')).toHaveAttribute('aria-invalid', 'true');
    expect(bodies).toEqual([]);
  });

  it('puts a server field error on its field, focuses it, and keeps every typed value', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(400, 'validation-error', CONTACTS_PATH, {
          errors: [{ pointer: '#/email', detail: 'email is not valid' }],
        }),
      ),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.type(field(form, 'Email'), 'jane@example.com');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(
      await within(form).findByText('Check the email address and try again.'),
    ).toBeInTheDocument();
    expect(field(form, 'Email')).toHaveFocus();
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');
    expect(field(form, 'Email')).toHaveValue('jane@example.com');
    expect(
      within(form).queryByText(/email is not valid/),
    ).not.toBeInTheDocument();
  });

  it('shows the limit reason for a conflict, and keeps the form and its values', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(409, 'conflict', CONTACTS_PATH),
      ),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'An application can have at most 20 contacts. Delete one to add another.',
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');
  });

  it('shows the rate limit text for a rate-limited answer, and the network text when there is no answer', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(429, 'rate-limited', CONTACTS_PATH, {
          retryAfterSeconds: 60,
        }),
      ),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Too many requests. Wait a minute and try again.',
    );

    let posts = 1;
    server.use(
      http.post(CONTACTS_URL, () => {
        posts += 1;
        return HttpResponse.error();
      }),
    );
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Could not reach the server. Check your connection and try again.',
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');
    expect(posts).toBe(2);
  });

  it('sends one request when Save is submitted twice in one task', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ hold: hold.opened });
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');

    fireEvent.submit(form);
    fireEvent.submit(form);
    hold.open();

    await within(contactsCard()).findByRole('heading', {
      name: 'Recruiter contacts · 1',
    });
    expect(bodies).toHaveLength(1);
  });

  it('keeps the form open when Escape follows Save in the same task, and still adds the contact', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');

    fireEvent.submit(form);
    fireEvent.keyDown(form, { key: 'Escape' });

    expect(
      screen.getByRole('form', { name: 'New contact' }),
    ).toBeInTheDocument();
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(bodies).toHaveLength(1);
  });

  it('keeps the form open when Cancel follows Save in the same task', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');

    fireEvent.submit(form);
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));

    expect(
      screen.getByRole('form', { name: 'New contact' }),
    ).toBeInTheDocument();
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(bodies).toHaveLength(1);
  });

  it('retries after a failure with the kept text, and the retry that succeeds adds the contact', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () => unavailableResponse(CONTACTS_PATH), {
        once: true,
      }),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      "Couldn't save the contact. Try again.",
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');

    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(bodies).toEqual([
      {
        name: 'Jane Recruiter',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      },
    ]);
  });

  it('shows that the application is gone when the save answers application-not-found', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(404, 'application-not-found', CONTACTS_PATH),
      ),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'This application no longer exists. It may have been deleted.',
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');
  });

  it('shows the save failure text for a 5xx answer, and keeps the typed text', async () => {
    const user = userEvent.setup();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(500, 'internal-error', CONTACTS_PATH),
      ),
    );
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      "Couldn't save the contact. Try again.",
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');
  });

  it('shows nothing when the session ended before the save answered', async () => {
    const user = userEvent.setup();
    const hold = gate();
    renderPage();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, async () => {
        await hold.opened;
        return problemResponse(500, 'internal-error', CONTACTS_PATH);
      }),
    );
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    endTokenSession();
    hold.open();

    await waitFor(() =>
      expect(
        within(form).getByRole('button', { name: 'Add contact' }),
      ).not.toHaveAttribute('aria-busy'),
    );
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't save the contact. Try again."),
    ).not.toBeInTheDocument();
  });

  it('logs a save that fails after the user left the page, and shows nothing', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail();
    server.use(
      http.post(CONTACTS_URL, async () => {
        await hold.opened;
        return unavailableResponse(CONTACTS_PATH);
      }),
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const { router } = renderRoutes(
      [
        { path: '/applications/:id', element: <ApplicationDetailPage /> },
        { path: '/', element: <p>Board page</p> },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    await act(async () => {
      await router.navigate('/');
    });
    expect(screen.getByText('Board page')).toBeInTheDocument();
    hold.open();

    await waitFor(() =>
      expect(errorLog).toHaveBeenCalledWith(
        'contact save failed',
        expect.objectContaining({ status: 503 }),
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't save the contact. Try again."),
    ).not.toBeInTheDocument();
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('Jane Recruiter');
  });

  it('does not take the focus back to Add when the user moved it out of the form before the answer', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ hold: hold.opened });
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    const notesButton = screen.getByRole('button', {
      name: /^(Add|Edit) notes$/,
    });
    act(() => {
      notesButton.focus();
    });
    hold.open();

    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    expect(notesButton).toHaveFocus();
    expect(addButton()).not.toHaveFocus();
  });

  it('does not open the form at the limit: Add stays focusable, is marked disabled, and says why', async () => {
    const user = userEvent.setup();
    const twenty = Array.from({ length: 20 }, (_, index) =>
      buildContact({
        id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        createdAt: `2026-11-07T10:${String(index).padStart(2, '0')}:00.000Z`,
      }),
    );
    serveDetail({ contacts: twenty });
    renderPage();
    const card = await screen.findByRole('region', {
      name: /Recruiter contacts/,
    });
    const add = within(card).getByRole('button', { name: 'Add contact' });

    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription('Limit of 20 contacts reached.');
    await user.click(add);
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    add.focus();
    expect(add).toHaveFocus();
  });

  it('closes on Cancel without a request, and on Escape, with focus back on Add', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    let form = await openForm(user);
    await user.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    expect(addButton()).toHaveFocus();

    form = await openForm(user);
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    expect(addButton()).toHaveFocus();
    expect(bodies).toEqual([]);
  });

  it('does not close on Escape that ends an IME composition', async () => {
    const user = userEvent.setup();
    serveDetail();
    renderPage();
    const form = await openForm(user);

    fireEvent.keyDown(field(form, 'Name'), {
      key: 'Escape',
      isComposing: true,
    });

    expect(
      screen.getByRole('form', { name: 'New contact' }),
    ).toBeInTheDocument();
  });
});

const JANE_ID = '30000000-0000-4000-8000-0000000000a1';
const SECOND_ID = '30000000-0000-4000-8000-0000000000a2';
const CONTACT_PATH = `/api/v1/applications/${APPLICATION_ID}/contacts/${JANE_ID}`;

/** The saved contacts the edit tests start from: Jane with every field, and a second one with a name only. */
function savedJane(): RecruiterContact {
  return buildContact({
    id: JANE_ID,
    name: 'Jane Recruiter',
    email: 'jane@example.com',
    phone: '+358 40 123',
    profileUrl: 'https://www.linkedin.com/in/jane',
    note: 'Prefers mornings.',
    createdAt: '2026-11-07T10:00:00.000Z',
  });
}

function savedSecond(): RecruiterContact {
  return buildContact({
    id: SECOND_ID,
    name: 'Sam Scout',
    email: null,
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-07T11:00:00.000Z',
  });
}

/** Opens the edit form of a contact by its row button, and returns the form. */
async function openEdit(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }));
  return screen.findByRole('form', { name: 'Edit contact' });
}

describe('editing a recruiter contact', () => {
  it('sends only the changed fields, saves, announces it, and returns focus to the renamed row', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter');

    await user.clear(field(form, 'Name'));
    await user.type(field(form, 'Name'), 'Jane Roe');
    await user.clear(within(form).getByRole('textbox', { name: 'Note' }));
    await user.type(
      within(form).getByRole('textbox', { name: 'Note' }),
      'Calls after noon.',
    );
    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    expect(patches).toEqual([
      { id: JANE_ID, body: { name: 'Jane Roe', note: 'Calls after noon.' } },
    ]);
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Saved Jane Roe.',
    );
    expect(
      screen.queryByRole('form', { name: 'Edit contact' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Jane Roe' })).toHaveFocus();
  });

  it('clears a saved field the form blanked by sending null for it', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');

    await user.clear(field(form, 'Email'));
    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    expect(patches).toEqual([{ id: JANE_ID, body: { email: null } }]);
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Saved Jane Recruiter.',
    );
  });

  it('closes an edit that changes nothing without a request and without an announcement', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');

    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    expect(
      screen.queryByRole('form', { name: 'Edit contact' }),
    ).not.toBeInTheDocument();
    expect(patches).toEqual([]);
    expect(within(contactsCard()).getByRole('status')).toHaveTextContent('');
    expect(
      screen.getByRole('button', { name: 'Edit Jane Recruiter' }),
    ).toHaveFocus();
  });

  it('keeps the form and the typed text when the contact is gone on the server', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.patch(CONTACT_URL, () =>
        problemResponse(404, 'resource-not-found', CONTACT_PATH),
      ),
    );
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');

    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'This contact no longer exists.',
    );
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter Roe');
  });

  it('keeps the draft and the form when the application reloads and the contact changed or went', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    const { queryClient } = renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');

    setServerContacts([]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Edit Jane Recruiter' }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole('form', { name: 'Edit contact' }),
    ).toBeInTheDocument();
    expect(field(form, 'Name')).toHaveValue('Jane Recruiter Roe');
  });

  it('does not bring back a contact removed while its save was pending, and moves the focus to the heading', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.patch(CONTACT_URL, async () => {
        await hold.opened;
        return HttpResponse.json({ ...savedJane(), name: 'Jane Roe' });
      }),
    );
    const { queryClient } = renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');
    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    setServerContacts([]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    // The reload removes the row: wait until its name is gone, so the check below runs after it.
    await waitFor(() =>
      expect(screen.queryByText('Jane Recruiter')).not.toBeInTheDocument(),
    );
    // The reload after the save fails, so the cache keeps what the save wrote, and the check below sees it.
    server.use(
      http.get(APPLICATION_URL, () => unavailableResponse(DETAIL_PATH)),
    );
    hold.open();
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID))
          ?.status,
      ).toBe('error'),
    );

    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Saved Jane Roe.',
    );
    expect(screen.queryByText('Jane Roe')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Edit / }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Recruiter contacts/ }),
    ).toHaveFocus();
  });

  it('hides Add and every row action while the add form is open', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    const form = await openForm(user);

    expect(
      screen.queryByRole('button', { name: /^Edit / }),
    ).not.toBeInTheDocument();
    expect(
      within(contactsCard()).getAllByRole('button', { name: 'Add contact' }),
    ).toEqual([within(form).getByRole('button', { name: 'Add contact' })]);
  });

  it('hides Add and every row action while the edit form is open', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');

    expect(
      screen.queryByRole('button', { name: /^Edit / }),
    ).not.toBeInTheDocument();
    expect(
      within(contactsCard()).getAllByRole('button', { name: 'Save contact' }),
    ).toEqual([within(form).getByRole('button', { name: 'Save contact' })]);
    expect(
      within(contactsCard()).queryAllByRole('button', { name: 'Add contact' }),
    ).toHaveLength(0);
  });

  it('keeps the edit form open when Escape follows Save in the same task, and still saves', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');

    fireEvent.submit(form);
    fireEvent.keyDown(form, { key: 'Escape' });

    expect(
      screen.getByRole('form', { name: 'Edit contact' }),
    ).toBeInTheDocument();
    const status = within(contactsCard()).getByRole('status');
    await waitFor(() =>
      expect(status).toHaveTextContent('Saved Jane Recruiter Roe.'),
    );
    expect(patches).toHaveLength(1);
  });

  it('sends one PATCH when an edit is submitted twice in one task', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');

    fireEvent.submit(form);
    fireEvent.submit(form);

    const status = within(contactsCard()).getByRole('status');
    await waitFor(() =>
      expect(status).toHaveTextContent('Saved Jane Recruiter Roe.'),
    );
    expect(patches).toHaveLength(1);
  });

  it('disables Cancel and ignores Escape while the edit is saving', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.patch(CONTACT_URL, async () => {
        await hold.opened;
        return HttpResponse.json({ ...savedJane(), name: 'Jane Roe' });
      }),
    );
    renderPage();
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');
    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    const cancel = within(form).getByRole('button', { name: 'Cancel' });
    await waitFor(() =>
      expect(cancel).toHaveAttribute('aria-disabled', 'true'),
    );
    await user.click(cancel);
    await user.keyboard('{Escape}');
    expect(
      screen.getByRole('form', { name: 'Edit contact' }),
    ).toBeInTheDocument();

    hold.open();
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Saved Jane Roe.',
    );
  });
});

const LEE_ID = '30000000-0000-4000-8000-0000000000a3';

function savedLee(): RecruiterContact {
  return buildContact({
    id: LEE_ID,
    name: 'Lee Talent',
    email: null,
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-07T12:00:00.000Z',
  });
}

/** Opens the delete confirmation of a contact by its row button, and returns the dialog. */
async function openDelete(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(
    await screen.findByRole('button', { name: `Delete ${name}` }),
  );
  return screen.findByRole('dialog', { name: 'Delete this contact?' });
}

/** The board with one application card, whose contact count is `count`. */
function boardWithCount(count: number) {
  return buildBoard({
    applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: count })],
  });
}

/** The names of the contact rows of the card, in their order on the screen. */
function rowNames(): string[] {
  const names = ['Jane Recruiter', 'Sam Scout', 'Lee Talent', 'New Person'];
  return within(contactsCard())
    .queryAllByRole('listitem')
    .map(
      (item) => names.find((name) => item.textContent?.includes(name)) ?? '?',
    );
}

describe('deleting a recruiter contact', () => {
  it('names the contact in the dialog; Cancel closes it, sends nothing, and returns the focus to that row', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');
    expect(dialog).toHaveTextContent(
      'Jane Recruiter will be removed from this application.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete Jane Recruiter' }),
    ).toHaveFocus();
    expect(deletes).toEqual([]);
    expect(rowNames()).toEqual(['Jane Recruiter', 'Sam Scout']);
  });

  it('closes on Escape with the focus back on that row, and sends nothing', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    await openDelete(user, 'Jane Recruiter');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete Jane Recruiter' }),
    ).toHaveFocus();
    expect(deletes).toEqual([]);
  });

  it('removes the row and drops the count before the answer, sends one request, announces it, and moves the focus to Add', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, async ({ params }) => {
        await hold.opened;
        const id = String(params.contactId);
        deletes.push(id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { queryClient } = renderPage(boardWithCount(2));
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByRole('heading', { name: 'Recruiter contacts · 1' }),
    ).toBeInTheDocument();
    expect(rowNames()).toEqual(['Sam Scout']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
      'Deleted Jane Recruiter.',
    );
    expect(addButton()).toHaveFocus();
    expect(boardCardCount(queryClient, APPLICATION_ID)).toBe(1);
    expect(deletes).toEqual([]);

    hold.open();
    await waitFor(() => expect(deletes).toEqual([JANE_ID]));
  });

  it('ignores a second confirm in the same task, so one request goes out', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(deletes).toEqual([JANE_ID]));
    expect(deletes).toHaveLength(1);
  });

  it('puts a failed delete back in its place, restores the count, and offers Retry, which deletes again', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH), {
        once: true,
      }),
    );
    const { queryClient } = renderPage(boardWithCount(2));
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();
    expect(rowNames()).toEqual(['Jane Recruiter', 'Sam Scout']);
    expect(boardCardCount(queryClient, APPLICATION_ID)).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(rowNames()).toEqual(['Sam Scout']));
    await waitFor(() => expect(deletes).toEqual([JANE_ID]));
  });

  it('puts back only its own contact when another delete succeeded meanwhile', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane(), savedSecond(), savedLee()] });
    server.use(
      http.delete(CONTACT_URL, async ({ params }) => {
        if (params.contactId !== JANE_ID) return undefined;
        await hold.opened;
        return unavailableResponse(CONTACT_PATH);
      }),
    );
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Delete Jane Recruiter' }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Delete',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete Lee Talent' }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Delete',
      }),
    );
    await waitFor(() => expect(rowNames()).toEqual(['Sam Scout']));

    hold.open();

    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(rowNames()).toEqual(['Jane Recruiter', 'Sam Scout']),
    );
    expect(deletes).toEqual([LEE_ID]);
  });

  it('keeps a contact added while the delete waited, and puts the failed one back in its order', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, async () => {
        await hold.opened;
        return unavailableResponse(CONTACT_PATH);
      }),
    );
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'New Person');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    hold.open();

    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(rowNames()).toEqual(['Jane Recruiter', 'Sam Scout', 'New Person']),
    );
  });

  it('counts a contact that is already gone as deleted, with no toast', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, () => {
        // The contact was removed on the server by another session.
        setServerContacts([savedSecond()]);
        return problemResponse(404, 'resource-not-found', CONTACT_PATH);
      }),
    );
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(rowNames()).toEqual(['Sam Scout']));
    expect(
      screen.queryByText("Couldn't delete Jane Recruiter."),
    ).not.toBeInTheDocument();
  });

  it('shows that the application is gone, with no Retry', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.delete(CONTACT_URL, () =>
        problemResponse(404, 'application-not-found', CONTACT_PATH),
      ),
    );
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByText('This application no longer exists.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
  });

  it('shows the rate limit text for a rate-limited answer', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.delete(CONTACT_URL, () =>
        problemResponse(429, 'rate-limited', CONTACT_PATH, {
          retryAfterSeconds: 60,
        }),
      ),
    );
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByText(
        'Too many requests. Wait a minute and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the network text when there is no answer', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    server.use(http.delete(CONTACT_URL, () => HttpResponse.error()));
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByText(
        'Could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
    expect(rowNames()).toEqual(['Jane Recruiter']);
  });

  it('makes Add usable again while a delete at the limit is pending, and restores the limit when it fails', async () => {
    const user = userEvent.setup();
    const hold = gate();
    const twenty = Array.from({ length: 20 }, (_, index) =>
      buildContact({
        id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        name: `Contact ${index + 1}`,
        createdAt: `2026-11-07T10:${String(index).padStart(2, '0')}:00.000Z`,
      }),
    );
    serveDetail({ contacts: twenty });
    server.use(
      http.delete(CONTACT_URL, async () => {
        await hold.opened;
        return unavailableResponse(CONTACT_PATH);
      }),
    );
    renderPage();
    const add = await screen.findByRole('button', { name: 'Add contact' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    const dialog = await openDelete(user, 'Contact 1');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(addButton()).not.toHaveAttribute('aria-disabled'),
    );
    expect(
      screen.queryByText('Limit of 20 contacts reached.'),
    ).not.toBeInTheDocument();

    hold.open();

    expect(
      await screen.findByText("Couldn't delete Contact 1."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(addButton()).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(
      screen.getByText('Limit of 20 contacts reached.'),
    ).toBeInTheDocument();
  });

  it('keeps a pending delete hidden when the list reloads before the answer', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, async ({ params }) => {
        await hold.opened;
        const id = String(params.contactId);
        deletes.push(id);
        setServerContacts(
          serverContacts.filter((contact) => contact.id !== id),
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { queryClient } = renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    // The server still holds Jane while the delete waits, and it has a new contact too. The reload brings
    // Jane back into the cache; the new contact must show, and Jane must not.
    setServerContacts([savedJane(), savedSecond(), savedLee()]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    await waitFor(() =>
      expect(rowNames()).toEqual(['Sam Scout', 'Lee Talent']),
    );
    expect(
      screen.getByRole('heading', { name: 'Recruiter contacts · 2' }),
    ).toBeInTheDocument();

    hold.open();
    await waitFor(() => expect(deletes).toEqual([JANE_ID]));
    await waitFor(() =>
      expect(rowNames()).toEqual(['Sam Scout', 'Lee Talent']),
    );
  });

  it('closes its dialog without a crash when a reload removes the contact, and puts the focus on the heading', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    const { queryClient } = renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    setServerContacts([savedSecond()]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    await waitFor(() =>
      expect(screen.queryByText('Jane Recruiter')).not.toBeInTheDocument(),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Recruiter contacts · 1' }),
    ).toHaveFocus();
  });

  it('hides the row Delete buttons while the add form is open', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    await openForm(user);

    expect(
      screen.queryByRole('button', { name: /^Delete / }),
    ).not.toBeInTheDocument();
  });

  it('logs a failed delete with its event and status, and no contact data', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH)),
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(errorLog).toHaveBeenCalledWith(
        'contact delete failed',
        expect.objectContaining({ status: 503 }),
      ),
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('Jane Recruiter');
  });
});

/** How many contact writes the cache has started, adds, edits and deletes alike. */
function contactWrites(queryClient: QueryClient): number {
  return queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.contact }).length;
}

describe('deleting a recruiter contact: sessions, offline, notes and leaving', () => {
  it('sends nothing when Retry is pressed in a new session, even if the contact is listed again', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH), {
        once: true,
      }),
    );
    const { queryClient } = renderPage(boardWithCount(2));
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();
    const before = contactWrites(queryClient);

    // The user signed out and in again; the contact is listed under the new session.
    endTokenSession();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(contactWrites(queryClient)).toBe(before);
    expect(deletes).toEqual([]);
  });

  it('keeps the row actions in place while the delete dialog is open', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();
    await openDelete(user, 'Jane Recruiter');

    expect(
      screen.getByRole('button', { name: 'Delete Sam Scout', hidden: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Edit Sam Scout', hidden: true }),
    ).toBeInTheDocument();
  });

  it('sends nothing when Retry is pressed after the contact is no longer listed', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH), {
        once: true,
      }),
    );
    const { queryClient } = renderPage(boardWithCount(2));
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();

    // Another session removed the contact; the list reloads without it.
    setServerContacts([savedSecond()]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    await waitFor(() => expect(rowNames()).toEqual(['Sam Scout']));
    const before = contactWrites(queryClient);

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(contactWrites(queryClient)).toBe(before);
    expect(deletes).toEqual([]);
  });

  it('shows the network text at once when offline, and the contact returns', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    let sent = 0;
    server.use(
      http.delete(CONTACT_URL, () => {
        sent += 1;
        return HttpResponse.error();
      }),
    );
    renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');

    onlineManager.setOnline(false);
    try {
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

      expect(
        await screen.findByText(
          'Could not reach the server. Check your connection and try again.',
        ),
      ).toBeInTheDocument();
      expect(sent).toBe(1);
      expect(rowNames()).toEqual(['Jane Recruiter']);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('waits behind a pending notes save, and both results stay', async () => {
    const user = userEvent.setup();
    const notesAnswer = gate();
    let serverNotes: string | null = null;
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.json({
          ...buildApplication({
            id: APPLICATION_ID,
            company: 'Lumo Health',
            role: 'Software Engineer',
            status: 'interview',
            notes: serverNotes,
          }),
          contacts: serverContacts,
        }),
      ),
      http.patch(APPLICATION_URL, async ({ request }) => {
        const body = (await request.json()) as { notes?: string | null };
        await notesAnswer.opened;
        serverNotes = body.notes ?? null;
        return HttpResponse.json({
          ...buildApplication({ id: APPLICATION_ID, notes: serverNotes }),
        });
      }),
    );
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: /^(Add|Edit) notes$/ }),
    );
    const notes = within(
      screen.getByRole('region', { name: 'Notes' }),
    ).getByRole('textbox', {
      name: 'Notes',
    });
    await user.type(notes, 'Met the recruiter.');
    await user.click(
      within(screen.getByRole('region', { name: 'Notes' })).getByRole(
        'button',
        { name: 'Save notes' },
      ),
    );
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(deletes).toEqual([]);

    notesAnswer.open();

    await waitFor(() => expect(deletes).toEqual([JANE_ID]));
    await waitFor(() => expect(rowNames()).toEqual(['Sam Scout']));
    expect(screen.getByText('Met the recruiter.')).toBeInTheDocument();
  });

  it('leaving the page before the delete fails: the contact is back in the cache, the toast shows, and the failure is logged once', async () => {
    const user = userEvent.setup();
    const answer = gate();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, async () => {
        await answer.opened;
        return unavailableResponse(CONTACT_PATH);
      }),
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const { queryClient, router } = renderRoutes(
      [
        { path: '/applications/:id', element: <ApplicationDetailPage /> },
        { path: '/', element: <p>Board page</p> },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    const dialog = await openDelete(user, 'Jane Recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await act(async () => {
      await router.navigate('/');
    });
    expect(screen.getByText('Board page')).toBeInTheDocument();
    answer.open();

    expect(
      await screen.findByText("Couldn't delete Jane Recruiter."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        queryClient
          .getQueryData<ApplicationDetail>(
            applicationKeys.detail(APPLICATION_ID),
          )
          ?.contacts.map((c) => c.name),
      ).toEqual(['Jane Recruiter', 'Sam Scout']),
    );
    expect(
      errorLog.mock.calls.filter(
        ([event]) => event === 'contact delete failed',
      ),
    ).toHaveLength(1);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('Jane Recruiter');
  });
});

describe('the contact form while a save runs', () => {
  it('makes the fields read-only, so text typed during the save is not lost and the focus stays', async () => {
    const user = userEvent.setup();
    const hold = gate();
    serveDetail({ hold: hold.opened });
    renderPage();
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    const name = field(form, 'Name');
    await waitFor(() => expect(name).toHaveAttribute('readonly'));
    await user.type(name, ' Extra');

    expect(name).toHaveValue('Jane Recruiter');
    expect(name).toHaveFocus();
    hold.open();
    expect(await within(contactsCard()).findByRole('status')).toHaveTextContent(
      'Added Jane Recruiter.',
    );
    expect(bodies).toEqual([
      {
        name: 'Jane Recruiter',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      },
    ]);
  });
});

describe('the delete failure toast', () => {
  it('closes after the default error time, so a name does not outlive the session', async () => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      serveDetail({ contacts: [savedJane()] });
      server.use(
        http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH)),
      );
      renderPage();
      const dialog = await openDelete(user, 'Jane Recruiter');
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(
        await screen.findByText("Couldn't delete Jane Recruiter."),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(7000);
      });
      expect(
        screen.getByText("Couldn't delete Jane Recruiter."),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1500);
      });
      await waitFor(() =>
        expect(
          screen.queryByText("Couldn't delete Jane Recruiter."),
        ).not.toBeInTheDocument(),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

/** The signed-in layout: its `main` is where the focus goes when the page is replaced. */
function ShellWithMain() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Outlet />
    </main>
  );
}

describe('a contact save that ends with the application gone', () => {
  it('moves the focus to the page content when the form is replaced by the not found page', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [] });
    server.use(
      http.post(CONTACTS_URL, () =>
        problemResponse(404, 'application-not-found', CONTACTS_PATH),
      ),
    );
    renderRoutes(
      [
        {
          element: <ShellWithMain />,
          children: [
            { path: '/applications/:id', element: <ApplicationDetailPage /> },
          ],
        },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    const form = await openForm(user);
    await user.type(field(form, 'Name'), 'Jane Recruiter');
    server.use(
      http.get(APPLICATION_URL, () =>
        problemResponse(404, 'application-not-found', DETAIL_PATH),
      ),
    );

    await user.click(within(form).getByRole('button', { name: 'Add contact' }));

    expect(
      await screen.findByText('Application not found'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('form', { name: 'New contact' }),
    ).not.toBeInTheDocument();
    expect(document.getElementById('main-content')).toHaveFocus();
  });
});

describe('the delete dialog of a contact', () => {
  it('opens with the focus on Cancel, the safe choice', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    renderPage();

    const dialog = await openDelete(user, 'Jane Recruiter');

    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
  });

  it('says the contact was not deleted, with no Retry, when a reload removed it while the dialog was open', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane(), savedSecond()] });
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(CONTACT_PATH), {
        once: true,
      }),
    );
    const { queryClient } = renderPage();
    const dialog = await openDelete(user, 'Jane Recruiter');
    setServerContacts([savedSecond()]);
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    await waitFor(() =>
      expect(screen.queryByText('Jane Recruiter')).not.toBeInTheDocument(),
    );

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByText('The contact was not deleted.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
  });
});

describe('a contact edit that ends with the application gone', () => {
  it('moves the focus to the page content when the edit form is replaced by the not found page', async () => {
    const user = userEvent.setup();
    serveDetail({ contacts: [savedJane()] });
    renderRoutes(
      [
        {
          element: <ShellWithMain />,
          children: [
            { path: '/applications/:id', element: <ApplicationDetailPage /> },
          ],
        },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    const form = await openEdit(user, 'Jane Recruiter');
    await user.type(field(form, 'Name'), ' Roe');
    server.use(
      http.patch(CONTACT_URL, () =>
        problemResponse(404, 'application-not-found', CONTACT_PATH),
      ),
      http.get(APPLICATION_URL, () =>
        problemResponse(404, 'application-not-found', DETAIL_PATH),
      ),
    );

    await user.click(
      within(form).getByRole('button', { name: 'Save contact' }),
    );

    expect(
      await screen.findByText('Application not found'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('form', { name: 'Edit contact' }),
    ).not.toBeInTheDocument();
    expect(document.getElementById('main-content')).toHaveFocus();
  });
});
