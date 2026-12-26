import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { applicationKeys } from '@/entities/application';
import { END_OF_STAGE_POSITION } from '@/features/move-application';
import {
  APPLICATION_URL,
  applicationFails,
  applicationNotFound,
  applicationReturns,
  buildApplication,
  buildStatusChange,
  historyFails,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import {
  MOVE_URL,
  moveFails,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
import { problemResponse } from '../../../../test/msw/handlers/auth';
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

  it('shows the vacancy link and the date the application was saved', async () => {
    server.use(
      applicationReturns(
        buildApplication({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          role: 'Software Engineer',
          status: 'interview',
          vacancyUrl: 'https://careers.lumohealth.example/jobs/1042',
          createdAt: '2026-10-19T09:00:00.000Z',
        }),
      ),
    );
    renderDetailAt(DETAIL_PATH);

    expect(await heading('Software Engineer')).toBeInTheDocument();
    expect(
      screen.getByRole('link', {
        name: 'careers.lumohealth.example/jobs/1042 (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://careers.lumohealth.example/jobs/1042');
    expect(screen.getByText('Saved Oct 19')).toBeInTheDocument();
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
    const title = screen.getByRole('heading', { level: 1 });
    expect(
      within(title.parentElement ?? title).getByText('Interview'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Interview',
    );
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

/** The row that holds the role and the stage badge; the stage select is outside it. */
function titleRow(): HTMLElement {
  const title = screen.getByRole('heading', { level: 1 });
  return title.parentElement ?? title;
}

async function chooseStage(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole('combobox', { name: 'Stage' }));
  await user.click(screen.getByRole('option', { name }));
}

/** The Retry button of the failure toast, once it can be clicked (see the board's move tests). */
async function findRetry() {
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: /Notifications/ }),
    ).not.toHaveStyle({ pointerEvents: 'none' }),
  );
  return retry;
}

describe('ApplicationDetailPage stage change', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED), historyReturns([CREATED_IN_APPLIED]));
  });

  it('sends the chosen stage to the end of it', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(bodies).toEqual([
        { status: 'offer', position: END_OF_STAGE_POSITION },
      ]),
    );
  });

  it('shows the new stage in the badge, the select and the back link at once', async () => {
    const user = userEvent.setup();
    const save = gate();
    server.use(moveSucceeds(() => save.opened));
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(within(titleRow()).getByText('Offer')).toBeInTheDocument(),
    );
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Offer',
    );
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/?stage=offer',
    );
    save.open();
  });

  it('announces the stage change in a polite live region', async () => {
    const user = userEvent.setup();
    server.use(moveSucceeds());
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText('Moved Lumo Health to the end of Offer.'),
    ).toHaveAttribute('aria-live', 'polite');
  });

  it('announces a change made by typing a stage letter on the closed select', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    const select = screen.getByRole('combobox', { name: 'Stage' });
    act(() => select.focus());

    // Typing a letter on the closed select chooses the stage that starts with it (typeahead).
    await user.keyboard('o');

    await waitFor(() =>
      expect(bodies).toEqual([
        { status: 'offer', position: END_OF_STAGE_POSITION },
      ]),
    );
    expect(
      await screen.findByText('Moved Lumo Health to the end of Offer.'),
    ).toBeInTheDocument();
  });

  it('announces the same change again after the list is opened and the stage is chosen', async () => {
    const user = userEvent.setup();
    server.use(moveSucceeds());
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');
    expect(
      await screen.findByText('Moved Lumo Health to the end of Offer.'),
    ).toBeInTheDocument();
    await chooseStage(user, 'Interview');
    await waitFor(() =>
      expect(
        screen.queryByText('Moved Lumo Health to the end of Offer.'),
      ).not.toBeInTheDocument(),
    );
    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText('Moved Lumo Health to the end of Offer.'),
    ).toBeInTheDocument();
  });

  it('keeps the focus on the select after a change', async () => {
    const user = userEvent.setup();
    server.use(moveSucceeds());
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveFocus(),
    );
  });

  it('shows the Applied date once the history has reloaded after a move into Applied', async () => {
    const user = userEvent.setup();
    const wishlistCreated = buildStatusChange({
      fromStatus: null,
      toStatus: 'wishlist',
      changedAt: '2026-10-19T09:00:00.000Z',
    });
    const appliedMove = buildStatusChange({
      fromStatus: 'wishlist',
      toStatus: 'applied',
      changedAt: '2026-11-07T10:15:30.000Z',
    });
    server.use(
      applicationReturns(
        buildApplication({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          role: 'Software Engineer',
          status: 'wishlist',
        }),
      ),
      historyReturns([wishlistCreated]),
      moveSucceeds(() => {
        server.use(historyReturns([wishlistCreated, appliedMove]));
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    expect(screen.getByText('Lumo Health')).toBeInTheDocument();

    await chooseStage(user, 'Applied');

    expect(
      await screen.findByText('Lumo Health · Applied Nov 7'),
    ).toBeInTheDocument();
  });

  it('puts the stage back and shows the failure when the save fails', async () => {
    const user = userEvent.setup();
    server.use(moveFails());
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The save to Offer failed, so it's back in Interview."),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Interview',
    );
    expect(within(titleRow()).getByText('Interview')).toBeInTheDocument();
  });

  it('sends the same change again on Retry', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(moveFails());
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await chooseStage(user, 'Offer');
    const retry = await findRetry();
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
        // The API now answers with the saved stage, as the refetch after the move will.
        server.use(applicationReturns({ ...SAVED, status: 'offer' }));
      }),
    );

    await user.click(retry);

    await waitFor(() =>
      expect(within(titleRow()).getByText('Offer')).toBeInTheDocument(),
    );
    expect(bodies).toEqual([
      { status: 'offer', position: END_OF_STAGE_POSITION },
    ]);
  });

  it('sends two quick changes one after the other, and shows the last one', async () => {
    const user = userEvent.setup();
    const save = gate();
    const bodies: unknown[] = [];
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
        await save.opened;
      }),
    );
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');
    await chooseStage(user, 'Rejected');

    expect(queryClient.isMutating()).toBe(2);
    expect(within(titleRow()).getByText('Rejected')).toBeInTheDocument();
    save.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toEqual([
      { status: 'offer', position: END_OF_STAGE_POSITION },
      { status: 'rejected', position: END_OF_STAGE_POSITION },
    ]);
  });

  it('shows the failure when the page is left during a failing move', async () => {
    const user = userEvent.setup();
    const save = gate();
    server.use(moveFails(() => save.opened));
    const { router } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await chooseStage(user, 'Offer');

    await act(async () => {
      await router.navigate('/');
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    save.open();

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
  });

  it('sends nothing when the current stage is chosen', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Interview');

    expect(queryClient.isMutating()).toBe(0);
    expect(screen.queryByText(/^Moved Lumo Health/)).not.toBeInTheDocument();
  });

  it('changes the stage without a cached board', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
        // The API now answers with the saved stage, as the refetch after the move will.
        server.use(applicationReturns({ ...SAVED, status: 'offer' }));
      }),
    );
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(within(titleRow()).getByText('Offer')).toBeInTheDocument(),
    );
    expect(bodies).toHaveLength(1);
    expect(queryClient.getQueryData(applicationKeys.board())).toBeUndefined();
  });
});

describe('ApplicationDetailPage when the application is deleted', () => {
  beforeEach(() => {
    server.use(applicationReturns(SAVED), historyReturns([CREATED_IN_APPLIED]));
  });

  it('shows not found, with no Retry, when a move of the deleted application fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(MOVE_URL, ({ request }) => {
        server.use(applicationNotFound());
        return problemResponse(
          404,
          'application-not-found',
          new URL(request.url).pathname,
        );
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
    expect(
      screen.getByText('This application no longer exists.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
    expect(await heading('Application not found')).toBeInTheDocument();
  });

  it('puts the stage back when the deleted application cannot be reloaded', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(MOVE_URL, ({ request }) => {
        // The reload after the failed move fails with a server error, not not found.
        server.use(applicationFails());
        return problemResponse(
          404,
          'application-not-found',
          new URL(request.url).pathname,
        );
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText('This application no longer exists.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(titleRow()).getByText('Interview')).toBeInTheDocument(),
    );
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Interview',
    );
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
  });

  it('keeps not found when another move fails after the application was found gone', async () => {
    const user = userEvent.setup();
    const save = gate();
    const refetchHeld = gate();
    server.use(moveFails(() => save.opened));
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await chooseStage(user, 'Offer');

    // The application is found gone while the move waits.
    server.use(applicationNotFound());
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });
    expect(await heading('Application not found')).toBeInTheDocument();
    // The reload after the failed move waits, so the state between the two is visible.
    server.use(applicationNotFound(() => refetchHeld.opened));
    save.open();

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(await heading('Application not found')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Software Engineer' }),
    ).not.toBeInTheDocument();
    refetchHeld.open();
  });

  it('shows the application again after a later load succeeds', async () => {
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

    server.use(applicationReturns(SAVED));
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });

    expect(await heading('Software Engineer')).toBeInTheDocument();
  });

  it.each([
    {
      where: 'a server error',
      handler: () => applicationFails(),
    },
    {
      where: 'a network failure',
      handler: () => http.get(APPLICATION_URL, () => HttpResponse.error()),
    },
  ])(
    'keeps not found after a later refetch fails with $where',
    async ({ handler }) => {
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

      server.use(handler());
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
    },
  );

  it('keeps the ordinary failure with Retry when a move fails with a 404 of another type', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(MOVE_URL, ({ request }) =>
        problemResponse(
          404,
          'resource-not-found',
          new URL(request.url).pathname,
        ),
      ),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText(
        "The save to Offer failed, so it's back in Interview.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('moves the focus to the not-found heading when Try again ends in not found', async () => {
    const user = userEvent.setup();
    server.use(applicationFails());
    renderDetailAt(DETAIL_PATH);
    const retry = await screen.findByRole('button', { name: 'Try again' });

    server.use(applicationNotFound());
    await user.click(retry);

    expect(await heading('Application not found')).toHaveFocus();
  });
});

describe('ApplicationDetailPage with an uppercase id in the URL', () => {
  it('shows the new stage after a change, for the same application', async () => {
    const user = userEvent.setup();
    server.use(
      applicationReturns(SAVED),
      historyReturns([CREATED_IN_APPLIED]),
      moveSucceeds(() => {
        // The reload after the save answers with the saved stage.
        server.use(applicationReturns({ ...SAVED, status: 'offer' }));
      }),
    );
    renderDetailAt(`/applications/${APPLICATION_ID.toUpperCase()}`);
    await heading('Software Engineer');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(within(titleRow()).getByText('Offer')).toBeInTheDocument(),
    );
  });
});

describe('ApplicationDetailPage focus after Try again', () => {
  it('leaves the focus alone when the user moved it elsewhere while Try again ran', async () => {
    const user = userEvent.setup();
    const answer = gate();
    server.use(applicationFails(), historyReturns([CREATED_IN_APPLIED]));
    // A control beside the page, which stays when the page changes.
    renderRoutes(
      [
        {
          path: '/applications/:id',
          element: (
            <>
              <button type="button">Elsewhere</button>
              <ApplicationDetailPage />
            </>
          ),
        },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    const retry = await screen.findByRole('button', { name: 'Try again' });
    server.use(
      applicationReturns(SAVED, async () => {
        await answer.opened;
      }),
    );
    await user.click(retry);
    // The user moves on to another control while the retry waits.
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => elsewhere.focus());

    answer.open();

    expect(await heading('Software Engineer')).toBeInTheDocument();
    expect(elsewhere).toHaveFocus();
  });
});
