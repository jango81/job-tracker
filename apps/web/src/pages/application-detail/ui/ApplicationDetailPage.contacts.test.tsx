import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  applicationKeys,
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

/** Opens the add form and returns it. */
async function openAdd(user: ReturnType<typeof userEvent.setup>) {
  return openForm(user);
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
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: /Jane/ }),
      ).not.toBeInTheDocument(),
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
    const form = await openAdd(user);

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
