import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { applicationKeys } from '@/entities/application';
import {
  applicationFails,
  applicationNotFound,
  applicationReturns,
  buildApplication,
  buildStatusChange,
  historyFails,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const OTHER_ID = '6d8f0a3b-2c4e-4f7a-9b0c-1d2e3f4a5b6c';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;

// The tests run in UTC, so this instant is 10:15 on the 7th of November.
const SAVED = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
  status: 'interview',
});
const CREATED_IN_APPLIED = buildStatusChange({
  fromStatus: null,
  toStatus: 'applied',
  changedAt: '2026-11-07T10:15:30.000Z',
});

function renderDetailAt(path: string) {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      { path: '/applications/:id', element: <ApplicationDetailPage /> },
    ],
    { initialEntries: [path] },
  );
}

/** A promise that the test settles, to hold a response open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

function heading(name: string) {
  return screen.findByRole('heading', { level: 1, name });
}

describe('ApplicationDetailPage', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED), historyReturns([CREATED_IN_APPLIED]));
  });

  it('shows a loading placeholder until the application arrives', async () => {
    renderDetailAt(DETAIL_PATH);

    expect(
      screen.getByRole('status', { name: 'Loading application' }),
    ).toBeInTheDocument();
    expect(await heading('Software Engineer')).toBeInTheDocument();
  });

  it('shows the role and the company with the Applied date', async () => {
    renderDetailAt(DETAIL_PATH);

    expect(await heading('Software Engineer')).toBeInTheDocument();
    expect(
      await screen.findByText('Lumo Health · Applied Nov 7'),
    ).toBeInTheDocument();
  });

  it('shows Application not found for an application the server does not know', async () => {
    server.use(applicationNotFound());
    renderDetailAt(DETAIL_PATH);

    expect(await heading('Application not found')).toBeInTheDocument();
    expect(screen.getByText('It may have been deleted.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('shows Application not found without a request for an id that is not a UUID', async () => {
    const requests: string[] = [];
    server.use(
      applicationReturns(SAVED, (request) => {
        requests.push(request.url);
      }),
      historyReturns([], (request) => {
        requests.push(request.url);
      }),
    );
    renderDetailAt('/applications/abc');

    expect(await heading('Application not found')).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('shows the load error, and Try again loads the application, moving focus to the heading', async () => {
    const user = userEvent.setup();
    server.use(applicationFails());
    renderDetailAt(DETAIL_PATH);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).toBeInTheDocument();

    server.use(applicationReturns(SAVED));
    await user.click(retry);

    expect(await heading('Software Engineer')).toHaveFocus();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('retries the history too when it failed with the application', async () => {
    const user = userEvent.setup();
    server.use(applicationFails(), historyFails());
    renderDetailAt(DETAIL_PATH);
    const retry = await screen.findByRole('button', { name: 'Try again' });

    let historyRequested = false;
    server.use(
      applicationReturns(SAVED),
      historyReturns([CREATED_IN_APPLIED], () => {
        historyRequested = true;
      }),
    );
    await user.click(retry);

    expect(
      await screen.findByText('Lumo Health · Applied Nov 7'),
    ).toBeInTheDocument();
    expect(historyRequested).toBe(true);
  });

  it('shows Application not found on a refetch that finds the application gone, though it was shown', async () => {
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    server.use(applicationNotFound());
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });

    expect(await heading('Application not found')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Software Engineer' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the shown application when another refetch fails', async () => {
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    server.use(applicationFails());
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Software Engineer',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).not.toBeInTheDocument();
  });

  it('shows the whole header, with the stage and Edit, when the history failed', async () => {
    server.use(historyFails());
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await waitFor(() => {
      expect(
        queryClient.getQueryState(applicationKeys.history(APPLICATION_ID))
          ?.status,
      ).toBe('error');
    });

    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/?stage=interview',
    );
    expect(screen.getByText('Interview')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/applications/${APPLICATION_ID}/edit`,
    );
  });

  it('shows the company without the Applied date when the history failed', async () => {
    server.use(historyFails());
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await waitFor(() => {
      expect(
        queryClient.getQueryState(applicationKeys.history(APPLICATION_ID))
          ?.status,
      ).toBe('error');
    });

    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
    expect(screen.queryByText(/Applied/)).not.toBeInTheDocument();
  });

  it('shows the company first and adds the Applied date when a slower history arrives', async () => {
    let releaseHistory!: () => void;
    const historyGate = new Promise<void>((resolve) => {
      releaseHistory = resolve;
    });
    server.use(
      historyReturns([CREATED_IN_APPLIED], async () => {
        await historyGate;
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    expect(screen.getByText('Lumo Health')).toBeInTheDocument();

    releaseHistory();

    expect(
      await screen.findByText('Lumo Health · Applied Nov 7'),
    ).toBeInTheDocument();
  });

  it('does not show the error of one application on the next one', async () => {
    server.use(applicationFails());
    const { router } = renderDetailAt(DETAIL_PATH);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).toBeInTheDocument();

    // The second application's answer is held back, so the test sees the page while it loads.
    const answer = gate();
    let requested = false;
    server.use(
      applicationReturns(
        buildApplication({
          id: OTHER_ID,
          company: 'Nimbus',
          role: 'Data Analyst',
        }),
        async () => {
          requested = true;
          await answer.opened;
        },
      ),
    );
    await act(async () => {
      await router.navigate(`/applications/${OTHER_ID}`);
    });
    await waitFor(() => expect(requested).toBe(true));

    expect(
      screen.getByRole('status', { name: 'Loading application' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).not.toBeInTheDocument();

    answer.open();

    expect(await heading('Data Analyst')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        level: 1,
        name: 'We could not load this application',
      }),
    ).not.toBeInTheDocument();
  });
});
