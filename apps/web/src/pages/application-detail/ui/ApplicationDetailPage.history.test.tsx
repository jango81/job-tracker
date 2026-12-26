import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationKeys,
  type ApplicationStatus,
  type StatusChange,
} from '@/entities/application';
import {
  APPLICATION_HISTORY_URL,
  APPLICATION_URL,
  buildApplication,
  buildStatusChange,
} from '../../../../test/msw/handlers/application';
import { MOVE_URL } from '../../../../test/msw/handlers/board';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '8f2a4b6c-1d3e-4f5a-9b7c-2e4f6a8b0c1d';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;

// The tests run in UTC: these instants are the 7th, 9th and 12th of November 2026.
const CREATED = buildStatusChange({
  fromStatus: null,
  toStatus: 'applied',
  changedAt: '2026-11-07T10:15:30.000Z',
});
const TO_INTERVIEW = buildStatusChange({
  fromStatus: 'applied',
  toStatus: 'interview',
  changedAt: '2026-11-09T09:00:00.000Z',
});
const TO_OFFER = buildStatusChange({
  fromStatus: 'interview',
  toStatus: 'offer',
  changedAt: '2026-11-12T09:00:00.000Z',
});

/** What the server holds: the stage, the history, and whether the history can be served. */
let state: {
  status: ApplicationStatus;
  items: StatusChange[];
  historyDown: boolean;
  appDown: boolean;
};

/** Serves the application and its history from `state`, and the reads answer from it. */
function serve({
  items = [CREATED, TO_INTERVIEW],
  historyDown = false,
  appDown = false,
}: { items?: StatusChange[]; historyDown?: boolean; appDown?: boolean } = {}) {
  state = { status: 'interview', items, historyDown, appDown };
  server.use(
    http.get(APPLICATION_URL, ({ request }) =>
      state.appDown
        ? unavailableResponse(new URL(request.url).pathname)
        : HttpResponse.json({
            ...buildApplication({
              id: APPLICATION_ID,
              company: 'Lumo Health',
              role: 'Software Engineer',
              status: state.status,
            }),
            contacts: [],
          }),
    ),
    http.get(APPLICATION_HISTORY_URL, ({ request }) =>
      state.historyDown
        ? unavailableResponse(new URL(request.url).pathname)
        : HttpResponse.json({ items: state.items }),
    ),
  );
}

/** The application as the cache holds it, so the page shows it without a load of its own. */
function seedApplication(queryClient: QueryClient) {
  queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), {
    ...buildApplication({
      id: APPLICATION_ID,
      company: 'Lumo Health',
      role: 'Software Engineer',
      status: 'interview',
    }),
    contacts: [],
  });
}

function renderDetailAt(
  path: string,
  seed?: (queryClient: QueryClient) => void,
) {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      { path: '/applications/:id', element: <ApplicationDetailPage /> },
    ],
    { initialEntries: [path], seed },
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

/** The entries of the status history card, in the order they are shown. */
function historyItems() {
  return within(
    screen.getByRole('region', { name: 'Status history' }),
  ).getAllByRole('listitem');
}

async function chooseStage(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole('combobox', { name: 'Stage' }));
  await user.click(screen.getByRole('option', { name }));
}

describe('ApplicationDetailPage status history during a stage change', () => {
  beforeEach(() => {
    serve();
  });

  it('keeps the old entries, with no new entry and no Current, while the move is saved', async () => {
    const user = userEvent.setup();
    const save = gate();
    server.use(
      http.patch(MOVE_URL, async () => {
        await save.opened;
        state.status = 'offer';
        state.items = [...state.items, TO_OFFER];
        return HttpResponse.json({});
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await waitFor(() => expect(historyItems()).toHaveLength(2));
    expect(historyItems()[0]).toHaveTextContent('Current');

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
        'Offer',
      ),
    );
    expect(historyItems()).toHaveLength(2);
    expect(historyItems()[0]).toHaveTextContent(
      'Moved from Applied to Interview Nov 9, 2026',
    );
    expect(screen.queryByText('Current')).not.toBeInTheDocument();

    save.open();

    await waitFor(() => expect(historyItems()).toHaveLength(3));
    expect(historyItems()[0]).toHaveTextContent(
      'Moved from Interview to Offer Nov 12, 2026 Current',
    );
    expect(historyItems()[1]).not.toHaveTextContent('Current');
  });

  it('puts Current back on the newest entry when the move fails', async () => {
    const user = userEvent.setup();
    const save = gate();
    server.use(
      http.patch(MOVE_URL, async ({ request }) => {
        await save.opened;
        return unavailableResponse(new URL(request.url).pathname);
      }),
    );
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await waitFor(() => expect(historyItems()).toHaveLength(2));

    await chooseStage(user, 'Offer');
    // The move is applied to the select at once; only then is "no Current" the state being tested.
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
        'Offer',
      ),
    );
    expect(screen.queryByText('Current')).not.toBeInTheDocument();

    save.open();

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
    expect(historyItems()).toHaveLength(2);
    expect(historyItems()[0]).toHaveTextContent('Current');
    expect(historyItems()[1]).not.toHaveTextContent('Current');
  });
});

describe('ApplicationDetailPage status history when it fails to load', () => {
  it('shows Try again for a failed first load while the rest of the page works', async () => {
    serve({ historyDown: true });
    renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');

    expect(
      await screen.findByText("Couldn't load the status history."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Vacancy' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument();
  });

  it('keeps Try again busy and focused during a retry, and shows the list and the Applied date on success', async () => {
    const user = userEvent.setup();
    serve({ historyDown: true });
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await screen.findByText("Couldn't load the status history.");

    // The retry is held open, so the card is seen while it runs.
    const release = gate();
    server.use(
      http.get(APPLICATION_HISTORY_URL, async ({ request }) => {
        await release.opened;
        return state.historyDown
          ? unavailableResponse(new URL(request.url).pathname)
          : HttpResponse.json({ items: state.items });
      }),
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    await user.click(retry);

    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
    expect(retry).toHaveFocus();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    release.open();
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.history(APPLICATION_ID))
          ?.errorUpdateCount,
      ).toBe(2),
    );
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).not.toHaveAttribute('aria-busy');

    state.historyDown = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(historyItems()).toHaveLength(2));
    expect(historyItems()[0]).toHaveTextContent(
      'Moved from Applied to Interview Nov 9, 2026 Current',
    );
    expect(
      screen.queryByText("Couldn't load the status history."),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Lumo Health · Applied Nov 7')).toBeInTheDocument();
  });

  it('keeps the cached entries when a refetch of the history fails', async () => {
    serve();
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await waitFor(() => expect(historyItems()).toHaveLength(2));

    state.historyDown = true;
    await act(() =>
      queryClient.refetchQueries({
        queryKey: applicationKeys.history(APPLICATION_ID),
      }),
    );

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.history(APPLICATION_ID))
          ?.errorUpdateCount,
      ).toBe(1),
    );
    expect(historyItems()).toHaveLength(2);
    expect(
      screen.queryByText("Couldn't load the status history."),
    ).not.toBeInTheDocument();
  });

  it('shows the placeholder, not the old failure, when the page is opened again while the history loads', async () => {
    serve({ historyDown: true });
    const { router } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await screen.findByText("Couldn't load the status history.");

    await act(() => router.navigate('/'));
    await screen.findByRole('heading', { level: 1, name: 'Board' });

    const release = gate();
    server.use(
      http.get(APPLICATION_HISTORY_URL, async () => {
        await release.opened;
        return HttpResponse.json({ items: state.items });
      }),
    );
    await act(() => router.navigate(DETAIL_PATH));
    await heading('Software Engineer');

    expect(
      screen.getByRole('status', { name: 'Loading status history' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    release.open();
    await waitFor(() => expect(historyItems()).toHaveLength(2));
  });
});

describe('ApplicationDetailPage status history when the load is paused offline', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('keeps Try again busy and focused when the history loads again after coming back online', async () => {
    const user = userEvent.setup();
    onlineManager.setOnline(false);
    serve();
    const release = gate();
    server.use(
      http.get(APPLICATION_HISTORY_URL, async () => {
        await release.opened;
        return HttpResponse.json({ items: state.items });
      }),
    );
    renderDetailAt(DETAIL_PATH, seedApplication);
    await heading('Software Engineer');

    // The history cannot run offline, so the card shows the failure with Try again.
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(
      screen.getByText("Couldn't load the status history."),
    ).toBeInTheDocument();
    await user.click(retry);

    act(() => {
      onlineManager.setOnline(true);
    });

    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
    expect(retry).toHaveFocus();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    release.open();
    await waitFor(() => expect(historyItems()).toHaveLength(2));
  });

  it('shows the card as loading, with no alert, when the application arrives after the history was paused offline', async () => {
    onlineManager.setOnline(false);
    serve();
    renderDetailAt(DETAIL_PATH);
    // Nothing is cached and both loads are paused: the page shows its own error.
    await screen.findByText('We could not load this application');

    const release = gate();
    server.use(
      http.get(APPLICATION_HISTORY_URL, async () => {
        await release.opened;
        return HttpResponse.json({ items: state.items });
      }),
    );
    act(() => {
      onlineManager.setOnline(true);
    });

    await heading('Software Engineer');
    expect(
      screen.getByRole('status', { name: 'Loading status history' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    release.open();
    await waitFor(() => expect(historyItems()).toHaveLength(2));
  });

  it('shows the card as loading, with no alert, when the page Try again loads the application before the history', async () => {
    const user = userEvent.setup();
    serve({ historyDown: true, appDown: true });
    renderDetailAt(DETAIL_PATH);
    await screen.findByText('We could not load this application');

    // The history is held open, so it is still loading when the application arrives.
    const release = gate();
    server.use(
      http.get(APPLICATION_HISTORY_URL, async ({ request }) => {
        await release.opened;
        return state.historyDown
          ? unavailableResponse(new URL(request.url).pathname)
          : HttpResponse.json({ items: state.items });
      }),
    );
    state.appDown = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await heading('Software Engineer');
    expect(
      screen.getByRole('status', { name: 'Loading status history' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    state.historyDown = false;
    release.open();
    await waitFor(() => expect(historyItems()).toHaveLength(2));
  });
});
