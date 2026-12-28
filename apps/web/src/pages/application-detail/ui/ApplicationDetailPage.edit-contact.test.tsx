import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { applicationKeys } from '@/entities/application';
import {
  APPLICATION_URL,
  CONTACT_URL,
} from '../../../../test/msw/handlers/application';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';
import {
  APPLICATION_ID,
  CONTACT_PATH,
  DETAIL_PATH,
  JANE_ID,
  ShellWithMain,
  contactsCard,
  field,
  gate,
  openEdit,
  openForm,
  renderPage,
  requests,
  resetContactState,
  savedJane,
  savedSecond,
  serveDetail,
  setServerContacts,
} from '../../../../test/application-contacts';

afterEach(resetContactState);

const { patches } = requests;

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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Saved Jane Roe.',
      ),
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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Saved Jane Recruiter.',
      ),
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
    // The status region is mounted and empty until the save answers: wait for the text itself.
    await waitFor(() =>
      expect(within(contactsCard()).getByRole('status')).toHaveTextContent(
        'Saved Jane Roe.',
      ),
    );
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
