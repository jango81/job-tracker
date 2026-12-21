import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  APPLICATIONS_URL,
  applicationReturns,
  buildApplication,
  createRejectedWith,
  createSucceeds,
  updateNotFound,
  updateRejectedWith,
} from '../../../../test/msw/handlers/application';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationFormPage } from './ApplicationFormPage';

const SAVE_FAILED = 'We could not save the application. Try again.';
const SOME_DETAILS =
  'Some details could not be accepted. Check the form and try again.';
const NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.';
const NOT_FOUND =
  'This application no longer exists. It may have been deleted.';
const LINK_MESSAGE =
  'Use a link with a full public address, such as https://example.com/job.';
const COMPANY_MESSAGE = 'Check the company name and try again.';
const STAGE_MESSAGE = 'Choose a stage from the list.';
const DATE_MESSAGE = 'Check the next step date and time and try again.';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const EDIT_PATH = `/applications/${APPLICATION_ID}/edit`;

afterEach(() => {
  vi.restoreAllMocks();
});

function renderCreateForm() {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/new',
        element: <ApplicationFormPage mode="create" />,
      },
      {
        path: '/applications/:id',
        element: <h1>Application detail</h1>,
      },
    ],
    { initialEntries: ['/applications/new?stage=applied'] },
  );
}

function renderEditForm() {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/:id/edit',
        element: <ApplicationFormPage mode="edit" />,
      },
    ],
    { initialEntries: [EDIT_PATH] },
  );
}

async function fillCompanyAndRole(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    await screen.findByRole('textbox', { name: 'Company' }),
    'Lumo Health',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Role' }),
    'Software Engineer',
  );
}

async function submitCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add to board' }));
}

/** Answers `POST /applications` with a 503 problem, as the API does while it cannot serve. */
function createFailsWithServerError(): HttpHandler {
  return http.post(APPLICATIONS_URL, ({ request }) =>
    unavailableResponse(new URL(request.url).pathname),
  );
}

/** Answers `POST /applications` with no response at all: the connection is down. */
function createNetworkFails(): HttpHandler {
  return http.post(APPLICATIONS_URL, () => HttpResponse.error());
}

/** Records the parsed body of each request that reaches the handler. */
function recordBody(bodies: unknown[]) {
  return async (request: Request) => {
    bodies.push(await request.json());
  };
}

describe('ApplicationForm server errors on create', () => {
  it('puts a 400 on the link field with its message, keeps the values and shows no save alert', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/vacancyUrl', detail: 'vacancyUrl must be a URL address' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    // The client accepts this link, and the API refuses it.
    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      'http://localhost',
    );

    await submitCreate(user);

    const link = await screen.findByRole('textbox', { name: 'Vacancy link' });
    expect(await screen.findByText(LINK_MESSAGE)).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-invalid', 'true');
    expect(link).toHaveAccessibleDescription(
      expect.stringContaining(LINK_MESSAGE),
    );
    expect(link).toHaveFocus();
    expect(screen.getByText('1 field needs attention')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(LINK_MESSAGE);
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
    expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue(
      'Software Engineer',
    );
    expect(link).toHaveValue('http://localhost');
  });

  it('focuses the first invalid field in form order when the server lists them in another order', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/notes', detail: 'notes is too long' },
        { pointer: '#/vacancyUrl', detail: 'vacancyUrl must be a URL address' },
        { pointer: '#/company', detail: 'company is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      'https://lumo.example/jobs/1',
    );

    await submitCreate(user);

    expect(await screen.findByText(COMPANY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByText(LINK_MESSAGE)).toBeInTheDocument();
    expect(
      screen.getByText('Check the notes and try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveFocus();
    expect(screen.getByText('3 fields need attention')).toBeInTheDocument();
  });

  it('puts a 400 on the Stage select and focuses it, through its trigger', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/status', detail: 'status is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    expect(await screen.findByText(STAGE_MESSAGE)).toBeInTheDocument();
    const stage = screen.getByRole('combobox', { name: 'Stage' });
    expect(stage).toHaveFocus();
    expect(stage).toHaveAttribute('aria-invalid', 'true');
  });

  it('clears a field error when that field is edited, and no alert comes back', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/vacancyUrl', detail: 'vacancyUrl must be a URL address' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      'http://localhost',
    );
    await submitCreate(user);
    expect(await screen.findByText(LINK_MESSAGE)).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      '/jobs/1',
    );

    await waitFor(() =>
      expect(screen.queryByText(LINK_MESSAGE)).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/fields? needs? attention/),
    ).not.toBeInTheDocument();
  });

  it('lets the user save again after a server error, with the fixed values', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      createRejectedWith([
        { pointer: '#/company', detail: 'company is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    await submitCreate(user);
    expect(await screen.findByText(COMPANY_MESSAGE)).toBeInTheDocument();

    server.use(createSucceeds(buildApplication(), recordBody(bodies)));
    await user.type(screen.getByRole('textbox', { name: 'Company' }), ' Labs');
    await submitCreate(user);

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ company: 'Lumo Health Labs' });
    // The save succeeded: the form leaves for the detail page.
    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(COMPANY_MESSAGE)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the field error and the mixed alert together when some details match no field', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    server.use(
      createRejectedWith([
        { pointer: '#/company', detail: 'company is invalid' },
        { pointer: '#/userId', detail: 'Unknown field.' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    expect(await screen.findByText(COMPANY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByText(SOME_DETAILS)).toBeInTheDocument();
    expect(screen.getByText('1 field needs attention')).toBeInTheDocument();
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
  });

  it('shows the could-not-save alert and no field error when no pointer matches a field', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    server.use(
      createRejectedWith([{ pointer: '#/userId', detail: 'Unknown field.' }]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_FAILED);
    expect(
      screen.queryByText(/fields? needs? attention/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Company' }),
    ).not.toHaveAttribute('aria-invalid');
  });

  it('clears the next step date error when the time changes', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/nextStepAt', detail: 'nextStepAt is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');
    await submitCreate(user);
    expect(await screen.findByText(DATE_MESSAGE)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Next step time'));
    expect(screen.getByText(DATE_MESSAGE)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Next step time'), '14:30');

    await waitFor(() =>
      expect(screen.queryByText(DATE_MESSAGE)).not.toBeInTheDocument(),
    );
  });

  // Blur re-checks must not erase a server error on the date: nothing was edited.
  it('keeps the next step date error when the date loses focus without a change (Tab)', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/nextStepAt', detail: 'nextStepAt is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    await user.type(date, '2026-11-20');
    await submitCreate(user);
    expect(await screen.findByText(DATE_MESSAGE)).toBeInTheDocument();

    await user.click(date);
    await user.tab();

    expect(screen.getByLabelText('Next step time')).toHaveFocus();
    expect(screen.getByText(DATE_MESSAGE)).toBeInTheDocument();
    expect(date).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the next step date error when the time is focused and left without typing', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/nextStepAt', detail: 'nextStepAt is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');
    await submitCreate(user);
    expect(await screen.findByText(DATE_MESSAGE)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Next step time'));
    await user.click(screen.getByRole('textbox', { name: 'Notes' }));

    expect(screen.getByText(DATE_MESSAGE)).toBeInTheDocument();
  });

  it('keeps the next step date error when a submit moves the focus to a rejected company field', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/company', detail: 'company is invalid' },
        { pointer: '#/nextStepAt', detail: 'nextStepAt is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    await user.type(date, '2026-11-20');
    date.focus();

    await user.keyboard('{Enter}');

    expect(await screen.findByText(COMPANY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveFocus();
    expect(screen.getByText(DATE_MESSAGE)).toBeInTheDocument();
  });

  it('clears the next step date error when the date changes', async () => {
    const user = userEvent.setup();
    server.use(
      createRejectedWith([
        { pointer: '#/nextStepAt', detail: 'nextStepAt is invalid' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    await user.type(date, '2026-11-20');
    await submitCreate(user);
    expect(await screen.findByText(DATE_MESSAGE)).toBeInTheDocument();

    await user.clear(date);
    await user.type(date, '2026-11-21');

    await waitFor(() =>
      expect(screen.queryByText(DATE_MESSAGE)).not.toBeInTheDocument(),
    );
  });

  it('logs one warning with the count of unmatched pointers, and no values', async () => {
    const user = userEvent.setup();
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    server.use(
      createRejectedWith([
        { pointer: '#/company', detail: 'Lumo Health is invalid' },
        { pointer: '#/userId', detail: 'Unknown field.' },
      ]),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    await screen.findByText(SOME_DETAILS);
    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      'application save pointer not mapped',
      { mode: 'create', unmatchedCount: 1 },
    );
    expect(JSON.stringify(consoleWarn.mock.calls)).not.toContain('Lumo');
  });
});

describe('ApplicationForm server errors on edit', () => {
  const SAVED = buildApplication({
    id: APPLICATION_ID,
    company: 'Lumo Health',
    role: 'Software Engineer',
    vacancyUrl: 'https://lumo.example/jobs/1',
    status: 'interview',
  });

  it('says the application no longer exists when the save finds it missing, and keeps the values', async () => {
    const user = userEvent.setup();
    server.use(applicationReturns(SAVED), updateNotFound());
    renderEditForm();
    await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_FOUND);
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
  });

  it('shows the could-not-save alert for a status error, since the edit form has no stage', async () => {
    const user = userEvent.setup();
    server.use(
      applicationReturns(SAVED),
      updateRejectedWith([
        { pointer: '#/status', detail: 'status is invalid' },
      ]),
    );
    renderEditForm();
    await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_FAILED);
    expect(
      screen.queryByRole('combobox', { name: 'Stage' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/fields? needs? attention/),
    ).not.toBeInTheDocument();
  });

  it('puts a company error on the field and shows no alert for a field-only answer', async () => {
    const user = userEvent.setup();
    server.use(
      applicationReturns(SAVED),
      updateRejectedWith([
        { pointer: '#/company', detail: 'company is invalid' },
      ]),
    );
    renderEditForm();
    const company = await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(COMPANY_MESSAGE)).toBeInTheDocument();
    expect(company).toHaveFocus();
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
    expect(
      within(company.closest('form') as HTMLElement).getAllByRole('alert'),
    ).toHaveLength(1);
  });
});

describe('ApplicationForm save alert and summary', () => {
  it('shows only the summary, not the plain save alert, once a field is in error after a 500', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(createFailsWithServerError());
    renderCreateForm();
    await fillCompanyAndRole(user);
    await submitCreate(user);
    expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Company' }));

    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
  });

  it('logs a 5xx answer once, and shows the generic alert', async () => {
    const user = userEvent.setup();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(createFailsWithServerError());
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_FAILED);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      'application save failed',
      expect.objectContaining({ mode: 'create', status: 503 }),
    );
  });

  it('shows the connection alert and logs one entry once for a network error', async () => {
    const user = userEvent.setup();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(createNetworkFails());
    renderCreateForm();
    await fillCompanyAndRole(user);

    await submitCreate(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE);
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      'application save failed',
      expect.objectContaining({ mode: 'create', errorName: 'AxiosError' }),
    );
  });
});
