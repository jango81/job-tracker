import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import {
  applicationKeys,
  type ApplicationDetail,
} from '@/entities/application';
import {
  APPLICATION_URL,
  buildApplication,
  buildContact,
  CONTACT_URL,
} from '../../../../test/msw/handlers/application';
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
  CONTACT_PATH,
  DETAIL_PATH,
  JANE_ID,
  LEE_ID,
  addButton,
  boardCardCount,
  boardWithCount,
  contactWrites,
  contactsCard,
  currentServerContacts,
  field,
  gate,
  openDelete,
  openForm,
  renderPage,
  requests,
  resetContactState,
  rowNames,
  savedJane,
  savedLee,
  savedSecond,
  serveDetail,
  setServerContacts,
} from '../../../../test/application-contacts';

afterEach(resetContactState);

const { deletes } = requests;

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
          currentServerContacts().filter((contact) => contact.id !== id),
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
          contacts: currentServerContacts(),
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
