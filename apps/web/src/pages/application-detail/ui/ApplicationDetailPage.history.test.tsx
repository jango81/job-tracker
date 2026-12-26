import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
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
};

/** Serves the application and its history from `state`, and the reads answer from it. */
function serve({
  items = [CREATED, TO_INTERVIEW],
  historyDown = false,
}: { items?: StatusChange[]; historyDown?: boolean } = {}) {
  state = { status: 'interview', items, historyDown };
  server.use(
    http.get(APPLICATION_URL, () =>
      HttpResponse.json({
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

    await chooseStage(user, 'Offer');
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

  it('keeps Try again after a second failure, and shows the list and the Applied date on success', async () => {
    const user = userEvent.setup();
    serve({ historyDown: true });
    const { queryClient } = renderDetailAt(DETAIL_PATH);
    await heading('Software Engineer');
    await screen.findByText("Couldn't load the status history.");

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.history(APPLICATION_ID))
          ?.errorUpdateCount,
      ).toBe(2),
    );
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();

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
});
