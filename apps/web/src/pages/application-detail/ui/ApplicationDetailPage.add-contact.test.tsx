import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import {
  APPLICATION_URL,
  buildContact,
  CONTACTS_URL,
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
import {
  APPLICATION_ID,
  CONTACTS_PATH,
  DETAIL_PATH,
  ShellWithMain,
  addButton,
  boardCardCount,
  contactsCard,
  field,
  gate,
  openForm,
  renderPage,
  requests,
  resetContactState,
  serveDetail,
} from '../../../../test/application-contacts';

afterEach(resetContactState);

const { bodies } = requests;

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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Added Jane Recruiter.',
      ),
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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Added Jane Recruiter.',
      ),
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

    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Added Jane Recruiter.',
      ),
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

    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Added Jane Recruiter.',
      ),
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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Added Jane Recruiter.',
      ),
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
