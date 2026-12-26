import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  APPLICATION_URL,
  applicationFails,
  applicationNotFound,
  applicationReturns,
  buildApplication,
  updateFails,
  updateSucceeds,
} from '../../../../test/msw/handlers/application';
import { applicationKeys } from '@/entities/application';
import { stubBadInput } from '../../../../test/bad-input';
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationFormPage } from './ApplicationFormPage';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const EDIT_PATH = `/applications/${APPLICATION_ID}/edit`;

// The tests run in UTC, so the instants below read as 13:30 and midnight on the 20th.
const SAVED = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
  vacancyUrl: 'https://lumo.example/jobs/1',
  status: 'interview',
  nextStepAt: '2026-11-20T13:30:00.000Z',
  nextStepLabel: 'Technical interview',
  notes: 'Bring the case study.',
});

function renderEditAt(path: string) {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/:id/edit',
        element: <ApplicationFormPage mode="edit" />,
      },
      {
        path: '/applications/:id',
        element: <h1>Application detail</h1>,
      },
    ],
    { initialEntries: [path] },
  );
}

describe('EditApplicationLoader', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED));
  });

  it('shows a loading placeholder until the application arrives', async () => {
    renderEditAt(EDIT_PATH);

    expect(
      screen.getByRole('status', { name: 'Loading application' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Edit application',
      }),
    ).toBeInTheDocument();
  });

  it('prefills the form from the saved application', async () => {
    renderEditAt(EDIT_PATH);

    expect(await screen.findByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
    expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue(
      'Software Engineer',
    );
    expect(screen.getByRole('textbox', { name: 'Vacancy link' })).toHaveValue(
      'https://lumo.example/jobs/1',
    );
    expect(screen.getByRole('textbox', { name: 'Next step' })).toHaveValue(
      'Technical interview',
    );
    expect(screen.getByLabelText('Next step date')).toHaveValue('2026-11-20');
    expect(screen.getByLabelText('Next step time')).toHaveValue('13:30');
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(
      'Bring the case study.',
    );
  });

  it('leaves the time empty for a next step at local midnight', async () => {
    server.use(
      applicationReturns(
        buildApplication({
          id: APPLICATION_ID,
          nextStepAt: '2026-11-20T00:00:00.000Z',
        }),
      ),
    );
    renderEditAt(EDIT_PATH);

    expect(await screen.findByLabelText('Next step date')).toHaveValue(
      '2026-11-20',
    );
    expect(screen.getByLabelText('Next step time')).toHaveValue('');
  });

  it('shows no Stage field and saves with the label of the edit form', async () => {
    renderEditAt(EDIT_PATH);

    await screen.findByRole('textbox', { name: 'Company' });
    expect(
      screen.queryByRole('combobox', { name: 'Stage' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Save changes' }),
    ).toBeInTheDocument();
  });

  it('sends the changes with PATCH, and no stage', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      updateSucceeds(SAVED, async (request) => {
        bodies.push(await request.json());
      }),
    );
    renderEditAt(EDIT_PATH);
    const role = await screen.findByRole('textbox', { name: 'Role' });

    await user.clear(role);
    await user.type(role, 'Backend Developer');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      company: 'Lumo Health',
      role: 'Backend Developer',
      vacancyUrl: 'https://lumo.example/jobs/1',
      nextStepAt: '2026-11-20T13:30:00.000Z',
      nextStepLabel: 'Technical interview',
      notes: 'Bring the case study.',
    });
    expect(bodies[0]).not.toHaveProperty('status');
  });

  it('keeps the changes and shows the alert when the save fails', async () => {
    const user = userEvent.setup();
    server.use(updateFails());
    renderEditAt(EDIT_PATH);
    const role = await screen.findByRole('textbox', { name: 'Role' });

    await user.clear(role);
    await user.type(role, 'Backend Developer');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not save the application. Try again.',
    );
    expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue(
      'Backend Developer',
    );
  });

  it('returns Close and Cancel to the board on the stage of the application', async () => {
    installDesktopLayout();
    renderEditAt(EDIT_PATH);
    // The header shows the plain board while loading; the stage is known once the form is there.
    await screen.findByRole('textbox', { name: 'Company' });

    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      '/?stage=interview',
    );
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/?stage=interview',
    );
  });

  it('shows Application not found, with a way back, for a missing application', async () => {
    server.use(applicationNotFound());
    renderEditAt(EDIT_PATH);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Application not found',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('It may have been deleted.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('shows Application not found without a request for an id that is not a UUID', async () => {
    let requests = 0;
    server.use(
      applicationReturns(SAVED, () => {
        requests += 1;
      }),
    );
    renderEditAt('/applications/abc/edit');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Application not found',
      }),
    ).toBeInTheDocument();
    expect(requests).toBe(0);
  });

  it('shows the load error with Try again, and loads the application on retry', async () => {
    const user = userEvent.setup();
    server.use(applicationFails());
    renderEditAt(EDIT_PATH);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).toBeInTheDocument();
    server.use(applicationReturns(SAVED));

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Edit application',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
  });

  it('shows the load error, not not-found, when the answer breaks the contract', async () => {
    server.use(
      http.get(APPLICATION_URL, () => HttpResponse.json({ id: 'not-a-uuid' })),
    );
    renderEditAt(EDIT_PATH);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).toBeInTheDocument();
  });
});

describe('EditApplicationLoader after the application has loaded', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED));
  });

  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it.each([
    { where: 'a server error', handler: (): HttpHandler => applicationFails() },
    { where: 'a 404', handler: (): HttpHandler => applicationNotFound() },
  ])(
    'keeps the form and the typed values when a background refetch gets $where',
    async ({ handler }) => {
      const user = userEvent.setup();
      const { queryClient } = renderEditAt(EDIT_PATH);
      const role = await screen.findByRole('textbox', { name: 'Role' });
      await user.clear(role);
      await user.type(role, 'Backend Developer');

      server.use(handler());
      await act(async () => {
        await queryClient.refetchQueries({
          queryKey: applicationKeys.detail(APPLICATION_ID),
        });
      });

      expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue(
        'Backend Developer',
      );
      expect(
        screen.queryByRole('heading', {
          name: 'We could not load this application',
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Application not found' }),
      ).not.toBeInTheDocument();
    },
  );

  it('keeps the same form and the typed values when the application is refetched with new data', async () => {
    const user = userEvent.setup();
    let reads = 0;
    // The first read is the load; the server answers with a changed role from then on.
    server.use(
      http.get(APPLICATION_URL, () => {
        reads += 1;
        const application =
          reads === 1 ? SAVED : { ...SAVED, role: 'Changed elsewhere' };
        return HttpResponse.json({ ...application, contacts: [] });
      }),
    );
    const { queryClient } = renderEditAt(EDIT_PATH);
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.clear(role);
    await user.type(role, 'Backend Developer');

    await queryClient.invalidateQueries({
      queryKey: applicationKeys.detail(APPLICATION_ID),
    });

    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByRole('textbox', { name: 'Role' })).toBe(role);
    expect(role).toHaveValue('Backend Developer');
  });

  it('shows the load error with a way back, not the placeholder, when the first load cannot run offline', async () => {
    onlineManager.setOnline(false);
    renderEditAt(EDIT_PATH);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: 'Loading application' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});

describe('EditApplicationLoader next step date', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED));
  });

  it('sends no PATCH while the saved next step date is half typed', async () => {
    const user = userEvent.setup();
    let patches = 0;
    server.use(
      updateSucceeds(SAVED, () => {
        patches += 1;
      }),
    );
    renderEditAt(EDIT_PATH);
    const date = await screen.findByLabelText('Next step date');
    await user.clear(date);
    stubBadInput(date, true);

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Enter a full, valid date.'),
    ).toBeInTheDocument();
    expect(date).toHaveFocus();
    expect(patches).toBe(0);
  });
});

describe('EditApplicationLoader notes counter', () => {
  it('starts the counter from the length of the saved notes', async () => {
    server.use(applicationReturns(SAVED));
    renderEditAt(EDIT_PATH);

    expect(
      await screen.findByRole('textbox', { name: 'Notes' }),
    ).toHaveAccessibleDescription('9979 characters left');
  });
});

describe('EditApplicationLoader with an uppercase id in the URL', () => {
  it('requests the application with the lowercase id', async () => {
    const paths: string[] = [];
    server.use(
      applicationReturns(SAVED, (request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    renderEditAt(`/applications/${APPLICATION_ID.toUpperCase()}/edit`);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Edit application',
      }),
    ).toBeInTheDocument();
    expect(paths).toEqual([`/api/v1/applications/${APPLICATION_ID}`]);
  });
});
