import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applicationKeys,
  useBoard,
  type Application,
  type ApplicationHistory,
  type ApplicationStatus,
  type Board,
} from '@/entities/application';
import { endSession } from '@/entities/session';
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import { buildApplication } from '../../../../test/msw/handlers/application';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
  MOVE_URL,
  moveFails,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { useMoveApplication } from './use-move-application';

const acme = buildBoardCard({ company: 'Acme Corp' });
const lumo = buildBoardCard({ company: 'Lumo Health' });
const birchway = buildBoardCard({ company: 'Birchway' });

const acmeToScreening = {
  id: acme.id,
  company: acme.company,
  status: 'screening',
  position: 0,
} as const;

/** Applied holds Acme Corp and Lumo Health; Screening holds Birchway. */
function sampleBoard() {
  return buildBoard({ applied: [acme, lumo], screening: [birchway] });
}

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/**
 * Renders the hook next to a loaded board, as the board page does, and counts the board loads. The
 * `applications` are written to the cache first, as detail pages leave them.
 */
async function renderMove({
  applications = [],
}: { applications?: Application[] } = {}) {
  let boardLoads = 0;
  server.use(
    boardReturns(sampleBoard(), () => {
      boardLoads += 1;
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  for (const application of applications) {
    queryClient.setQueryData(
      applicationKeys.detail(application.id),
      application,
    );
  }
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({ board: useBoard(), ...useMoveApplication() }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.board.isSuccess).toBe(true));
  return {
    queryClient,
    move: (variables: Parameters<typeof result.current.move>[0]) =>
      act(() => result.current.move(variables)),
    cached: () => queryClient.getQueryData<Board>(applicationKeys.board()),
    cachedApplication: (id: string) =>
      queryClient.getQueryData<Application>(applicationKeys.detail(id)),
    moveState: (id: string) => result.current.moveStates.get(id),
    boardLoads: () => boardLoads,
  };
}

/** Renders the hook without a board in the cache: only the application detail is cached. */
function renderMoveWithoutBoard(applications: Application[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  for (const application of applications) {
    queryClient.setQueryData(
      applicationKeys.detail(application.id),
      application,
    );
  }
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  }
  const { result } = renderHook(() => useMoveApplication(), { wrapper });
  return {
    queryClient,
    move: (variables: Parameters<typeof result.current.move>[0]) =>
      act(() => result.current.move(variables)),
    cached: () => queryClient.getQueryData<Board>(applicationKeys.board()),
    cachedApplication: (id: string) =>
      queryClient.getQueryData<Application>(applicationKeys.detail(id)),
  };
}

function companies(board: Board | undefined, status: ApplicationStatus) {
  return board?.columns
    .find((column) => column.status === status)
    ?.cards.map((card) => card.company);
}

/**
 * The Retry button of the failure toast, once it can be clicked: Radix lets the pointer through the
 * toast region until a commit after the one that shows the first toast.
 */
async function findRetry() {
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: /Notifications/ }),
    ).not.toHaveStyle({ pointerEvents: 'none' }),
  );
  return retry;
}

describe('useMoveApplication', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('moves the card in the cache at once and sends the target place', async () => {
    const requests: Array<{ path: string; body: unknown }> = [];
    const { move, cached } = await renderMove();
    server.use(
      moveSucceeds(async (request) => {
        requests.push({
          path: new URL(request.url).pathname,
          body: await request.json(),
        });
      }),
    );

    move(acmeToScreening);

    expect(companies(cached(), 'applied')).toEqual(['Lumo Health']);
    expect(companies(cached(), 'screening')).toEqual(['Acme Corp', 'Birchway']);
    await waitFor(() =>
      expect(requests).toEqual([
        {
          path: `/api/v1/applications/${acme.id}/move`,
          body: { status: 'screening', position: 0 },
        },
      ]),
    );
  });

  it('marks the contact list stale when the move saves', async () => {
    server.use(moveSucceeds());
    const { queryClient, move } = await renderMove();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());

    move(acmeToScreening);

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
      ).toBe(true),
    );
  });

  it('marks the contact list stale when the move fails and the card goes back', async () => {
    server.use(moveFails());
    const { queryClient, move } = await renderMove();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());

    move(acmeToScreening);

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
      ).toBe(true),
    );
  });

  it('is not undone by a board load that was already running', async () => {
    const save = gate();
    const load = gate();
    const { queryClient, move, cached } = await renderMove();
    const loadStarted = vi.fn();
    let loadAborted = false;
    server.use(
      moveSucceeds(() => save.opened),
      http.get(BOARD_URL, async ({ request }) => {
        request.signal.addEventListener('abort', () => {
          loadAborted = true;
        });
        loadStarted();
        await load.opened;
        return HttpResponse.json(sampleBoard());
      }),
    );
    const refetch = queryClient.refetchQueries({
      queryKey: applicationKeys.board(),
    });
    await waitFor(() => expect(loadStarted).toHaveBeenCalled());

    move(acmeToScreening);
    load.open();
    await act(() => refetch);

    expect(loadAborted).toBe(true);
    expect(companies(cached(), 'screening')).toEqual(['Acme Corp', 'Birchway']);
    save.open();
  });

  it('puts the card back and offers Retry and Dismiss when the save fails', async () => {
    const { move, cached } = await renderMove();
    server.use(moveFails());

    move(acmeToScreening);

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The save to Screening failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    expect(cached()).toEqual(sampleBoard());
    expect(logger.error).toHaveBeenCalledWith('card move failed', {
      errorName: 'ProblemDetailsError',
      status: 503,
      route: `/api/v1/applications/${acme.id}/move`,
    });
  });

  it('says that the order was not saved when a move inside one stage fails', async () => {
    const { move, cached } = await renderMove();
    server.use(moveFails());

    move({ ...acmeToScreening, status: 'applied', position: 1 });

    expect(companies(cached(), 'applied')).toEqual([
      'Lumo Health',
      'Acme Corp',
    ]);
    expect(
      await screen.findByText(
        "The new order wasn't saved, so it's back in its old place.",
      ),
    ).toBeInTheDocument();
    expect(cached()).toEqual(sampleBoard());
  });

  it('sends the same move again on Retry', async () => {
    const user = userEvent.setup();
    const save = gate();
    const bodies: unknown[] = [];
    const { move, cached } = await renderMove();
    server.use(moveFails());
    move(acmeToScreening);
    const retry = await findRetry();
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
        await save.opened;
      }),
    );

    await user.click(retry);

    await waitFor(() =>
      expect(bodies).toEqual([{ status: 'screening', position: 0 }]),
    );
    expect(companies(cached(), 'screening')).toEqual(['Acme Corp', 'Birchway']);
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
    save.open();
  });

  it('sends quick moves one by one and loads the board again once, after the last', async () => {
    const first = gate();
    const second = gate();
    const sent: string[] = [];
    const { queryClient, move, cached, boardLoads } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ params }) => {
        sent.push(String(params.id));
        await (sent.length === 1 ? first.opened : second.opened);
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({
      id: lumo.id,
      company: lumo.company,
      status: 'offer',
      position: 0,
    });

    expect(companies(cached(), 'screening')).toEqual(['Acme Corp', 'Birchway']);
    expect(companies(cached(), 'offer')).toEqual(['Lumo Health']);
    await waitFor(() => expect(sent).toEqual([acme.id]));
    first.open();
    await waitFor(() => expect(sent).toEqual([acme.id, lumo.id]));
    // The first move has settled, and no load may undo the second one.
    expect(queryClient.isFetching()).toBe(0);
    expect(boardLoads()).toBe(1);
    second.open();
    await waitFor(() => expect(boardLoads()).toBe(2));
  });

  it('keeps the move of another card when an earlier move fails', async () => {
    const second = gate();
    const { move, cached } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ params, request }) => {
        if (params.id === acme.id) {
          return unavailableResponse(new URL(request.url).pathname);
        }
        await second.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({
      id: lumo.id,
      company: lumo.company,
      status: 'offer',
      position: 0,
    });
    await screen.findByText("Couldn't move Acme Corp.");

    expect(companies(cached(), 'applied')).toEqual(['Acme Corp']);
    expect(companies(cached(), 'offer')).toEqual(['Lumo Health']);
    second.open();
  });

  it('leaves the card to a newer move of it when an earlier one fails', async () => {
    const second = gate();
    let requests = 0;
    const { move, cached } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ request }) => {
        requests += 1;
        if (requests === 1) {
          return unavailableResponse(new URL(request.url).pathname);
        }
        await second.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });
    // The second request goes out only after the first move has settled.
    await waitFor(() => expect(requests).toBe(2));

    expect(companies(cached(), 'offer')).toEqual(['Acme Corp']);
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
    second.open();
  });

  it('puts the card back in its last saved place when two moves of it fail', async () => {
    const { move, cached } = await renderMove();
    // The board load fails too, so only the rollback can correct the cache.
    server.use(
      moveFails(),
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });

    expect(
      await screen.findByText(
        "The save to Offer failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(cached()).toEqual(sampleBoard());
  });

  it('puts the card back where the earlier move saved it when only the newer one fails', async () => {
    let requests = 0;
    const { move, cached } = await renderMove();
    server.use(
      http.patch(MOVE_URL, ({ request }) => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json({})
          : unavailableResponse(new URL(request.url).pathname);
      }),
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });

    expect(
      await screen.findByText(
        "The save to Offer failed, so it's back in Screening.",
      ),
    ).toBeInTheDocument();
    expect(companies(cached(), 'screening')).toEqual(['Acme Corp', 'Birchway']);
  });

  it('never sends a waiting move after the session ended', async () => {
    const first = gate();
    const sent: string[] = [];
    const { queryClient, move, cached } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ params }) => {
        sent.push(String(params.id));
        await first.opened;
        return HttpResponse.json({});
      }),
    );
    move(acmeToScreening);
    move({ id: lumo.id, company: lumo.company, status: 'offer', position: 0 });
    await waitFor(() => expect(sent).toEqual([acme.id]));
    const [running] = queryClient.getMutationCache().getAll();

    act(() => endSession(queryClient));
    first.open();
    // The answer is refused, because it belongs to the ended session.
    await waitFor(() => expect(running?.state.status).toBe('error'));
    // A waiting move would go out in the tasks right after the running one settles.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(sent).toEqual([acme.id]);
    expect(cached()).toBeUndefined();
  });

  it('changes nothing when the session ended before the save failed', async () => {
    const save = gate();
    const started = vi.fn();
    const { queryClient, move, cached, moveState } = await renderMove();
    server.use(
      moveFails(async () => {
        started();
        await save.opened;
      }),
    );
    move(acmeToScreening);
    await waitFor(() => expect(started).toHaveBeenCalled());
    const [mutation] = queryClient.getMutationCache().getAll();

    // The next user's board is already in the cache when the answer arrives.
    const nextBoard = buildBoard({ screening: [acme] });
    act(() => {
      endTokenSession();
      queryClient.setQueryData(applicationKeys.board(), nextBoard);
    });
    save.open();
    await waitFor(() => expect(mutation?.state.status).toBe('error'));

    expect(cached()).toEqual(nextBoard);
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
    await waitFor(() => expect(moveState(acme.id)).toBeUndefined());
  });

  it('does not retry a move after a newer move of the same card', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    const { queryClient, move } = await renderMove();
    server.use(moveFails());
    move(acmeToScreening);
    const retry = await findRetry();
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
      }),
    );
    move({ ...acmeToScreening, status: 'offer' });
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    await user.click(retry);

    expect(queryClient.isMutating()).toBe(0);
    expect(bodies).toEqual([{ status: 'offer', position: 0 }]);
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
  });

  it('still retries a move after a newer move of another card', async () => {
    const user = userEvent.setup();
    const sent: string[] = [];
    const { queryClient, move } = await renderMove();
    server.use(moveFails());
    move(acmeToScreening);
    const retry = await findRetry();
    server.use(
      http.patch(MOVE_URL, ({ params }) => {
        sent.push(String(params.id));
        return HttpResponse.json({});
      }),
    );
    move({ id: lumo.id, company: lumo.company, status: 'offer', position: 0 });
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    await user.click(retry);

    await waitFor(() => expect(sent).toEqual([lumo.id, acme.id]));
  });

  it('does not retry from a toast that outlived its session', async () => {
    const user = userEvent.setup();
    const { move, cached, queryClient } = await renderMove();
    server.use(moveFails());
    move(acmeToScreening);
    const retry = await findRetry();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    act(() => endTokenSession());
    await user.click(retry);

    expect(queryClient.isMutating()).toBe(0);
    expect(cached()).toEqual(sampleBoard());
  });

  it('marks every card with a running or waiting move as saving, until it is saved', async () => {
    const first = gate();
    const second = gate();
    const sent: string[] = [];
    const { move, moveState } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ params }) => {
        sent.push(String(params.id));
        await (sent.length === 1 ? first.opened : second.opened);
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ id: lumo.id, company: lumo.company, status: 'offer', position: 0 });

    expect(moveState(acme.id)).toBe('saving');
    expect(moveState(lumo.id)).toBe('saving');
    expect(moveState(birchway.id)).toBeUndefined();
    first.open();
    await waitFor(() => expect(moveState(acme.id)).toBeUndefined());
    expect(moveState(lumo.id)).toBe('saving');
    second.open();
    await waitFor(() => expect(moveState(lumo.id)).toBeUndefined());
  });

  it('marks a card that was put back, and shows it as saving again on Retry', async () => {
    const user = userEvent.setup();
    const save = gate();
    const { move, moveState } = await renderMove();
    server.use(moveFails());

    move(acmeToScreening);
    await waitFor(() => expect(moveState(acme.id)).toBe('rolled-back'));
    const retry = await findRetry();
    server.use(moveSucceeds(() => save.opened));
    await user.click(retry);

    expect(moveState(acme.id)).toBe('saving');
    save.open();
    await waitFor(() => expect(moveState(acme.id)).toBeUndefined());
  });

  it('shows a card that was put back as saving when it is moved again', async () => {
    const save = gate();
    const { move, moveState } = await renderMove();
    server.use(moveFails());
    move(acmeToScreening);
    await waitFor(() => expect(moveState(acme.id)).toBe('rolled-back'));
    server.use(moveSucceeds(() => save.opened));

    move({ ...acmeToScreening, status: 'offer' });

    expect(moveState(acme.id)).toBe('saving');
    save.open();
  });

  it('keeps a card saving when an earlier move of it fails and a newer one waits', async () => {
    const second = gate();
    let requests = 0;
    const { move, moveState } = await renderMove();
    server.use(
      http.patch(MOVE_URL, async ({ request }) => {
        requests += 1;
        if (requests === 1) {
          return unavailableResponse(new URL(request.url).pathname);
        }
        await second.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });
    // The second request goes out only after the first move has settled.
    await waitFor(() => expect(requests).toBe(2));

    expect(moveState(acme.id)).toBe('saving');
    second.open();
  });

  it('fails at once without a connection', async () => {
    const { move, cached } = await renderMove();
    server.use(http.patch(MOVE_URL, () => HttpResponse.error()));
    act(() => onlineManager.setOnline(false));

    move(acmeToScreening);

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    expect(cached()).toEqual(sampleBoard());
  });
});

const acmeDetail = buildApplication({
  id: acme.id,
  company: 'Acme Corp',
  role: 'Backend Developer',
  status: 'applied',
  notes: 'Kept notes',
});
const lumoDetail = buildApplication({
  id: lumo.id,
  company: 'Lumo Health',
  status: 'applied',
});

describe('useMoveApplication and the cached application', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('sets the stage of the cached application at once and keeps its other fields', async () => {
    const save = gate();
    const { move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(moveSucceeds(() => save.opened));

    move(acmeToScreening);

    expect(cachedApplication(acme.id)).toEqual({
      ...acmeDetail,
      status: 'screening',
    });
    save.open();
  });

  it('does not create an application entry when the application is not cached', async () => {
    const { queryClient, move, cachedApplication } = await renderMove();
    server.use(moveSucceeds());

    move(acmeToScreening);

    expect(cachedApplication(acme.id)).toBeUndefined();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApplication(acme.id)).toBeUndefined();
  });

  it('puts the stage back when the save fails, and keeps the fields changed meanwhile', async () => {
    const save = gate();
    const { queryClient, move, cached, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(moveFails(() => save.opened));

    move(acmeToScreening);
    // Another part of the page saves a note while the move waits.
    queryClient.setQueryData(applicationKeys.detail(acme.id), {
      ...acmeDetail,
      status: 'screening',
      notes: 'Changed meanwhile',
    });
    save.open();

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    expect(cachedApplication(acme.id)).toEqual({
      ...acmeDetail,
      notes: 'Changed meanwhile',
    });
    expect(cached()).toEqual(sampleBoard());
  });

  it('names the previous stage from the cached application when the board is not cached', async () => {
    const { move, cached, cachedApplication } = renderMoveWithoutBoard([
      acmeDetail,
    ]);
    server.use(moveFails());

    move(acmeToScreening);

    expect(
      await screen.findByText(
        "The save to Screening failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(cachedApplication(acme.id)).toEqual(acmeDetail);
    expect(cached()).toBeUndefined();
  });

  it('says the application no longer exists, without Retry, when the card was deleted meanwhile', async () => {
    const { queryClient, move, cached } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(
      http.patch(MOVE_URL, ({ request }) =>
        problemResponse(
          404,
          'application-not-found',
          new URL(request.url).pathname,
        ),
      ),
    );

    move(acmeToScreening);

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    expect(
      screen.getByText('This application no longer exists.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    // The card still goes back on the board, until the board loads without it.
    expect(cached()).toEqual(sampleBoard());
    expect(
      queryClient.getQueryState(applicationKeys.detail(acme.id))?.isInvalidated,
    ).toBe(true);
  });

  it('keeps the ordinary failure with Retry for a 404 of another type', async () => {
    const { move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(
      http.patch(MOVE_URL, ({ request }) =>
        problemResponse(
          404,
          'resource-not-found',
          new URL(request.url).pathname,
        ),
      ),
    );

    move(acmeToScreening);

    expect(
      await screen.findByText(
        "The save to Screening failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(cachedApplication(acme.id)).toEqual(acmeDetail);
  });

  it('sets the stage again on Retry', async () => {
    const user = userEvent.setup();
    const save = gate();
    const { move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(moveFails());
    move(acmeToScreening);
    const retry = await findRetry();
    expect(cachedApplication(acme.id)?.status).toBe('applied');
    server.use(moveSucceeds(() => save.opened));

    await user.click(retry);

    await waitFor(() =>
      expect(cachedApplication(acme.id)?.status).toBe('screening'),
    );
    save.open();
  });

  it('changes nothing in the cached application when the session ended before the save failed', async () => {
    const save = gate();
    const started = vi.fn();
    const { queryClient, move } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(
      moveFails(async () => {
        started();
        await save.opened;
      }),
    );
    move(acmeToScreening);
    await waitFor(() => expect(started).toHaveBeenCalled());
    const [mutation] = queryClient.getMutationCache().getAll();

    // The next user's application is in the cache when the answer arrives.
    const nextApplication = buildApplication({
      id: acme.id,
      company: 'Other user company',
      status: 'wishlist',
    });
    act(() => {
      endTokenSession();
      queryClient.setQueryData(
        applicationKeys.detail(acme.id),
        nextApplication,
      );
    });
    save.open();
    await waitFor(() => expect(mutation?.state.status).toBe('error'));

    expect(
      queryClient.getQueryData<Application>(applicationKeys.detail(acme.id)),
    ).toEqual(nextApplication);
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
  });

  it('returns the stage to the one before the first of two quick moves when both fail', async () => {
    const { move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    // The board load fails too, so only the rollback can correct the cache.
    server.use(
      moveFails(),
      http.get(BOARD_URL, () => unavailableResponse(BOARD_URL)),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });

    expect(
      await screen.findByText(
        "The save to Offer failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(cachedApplication(acme.id)).toEqual(acmeDetail);
  });

  it('keeps the stage of the newer move when the first of two quick moves fails and the second saves', async () => {
    const second = gate();
    let requests = 0;
    const { queryClient, move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(
      http.patch(MOVE_URL, async ({ request }) => {
        requests += 1;
        if (requests === 1) {
          return unavailableResponse(new URL(request.url).pathname);
        }
        await second.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });
    // The second request goes out only after the first move has settled.
    await waitFor(() => expect(requests).toBe(2));
    expect(cachedApplication(acme.id)?.status).toBe('offer');

    second.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(cachedApplication(acme.id)?.status).toBe('offer');
    expect(screen.queryByText("Couldn't move Acme Corp.")).toBeNull();
  });

  it('marks the cached application and its history as stale after the last move of it saves', async () => {
    const { queryClient, move } = await renderMove({
      applications: [acmeDetail],
    });
    queryClient.setQueryData(applicationKeys.history(acme.id), {
      items: [],
    } satisfies ApplicationHistory);
    server.use(moveSucceeds());

    move(acmeToScreening);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(
      queryClient.getQueryState(applicationKeys.detail(acme.id))?.isInvalidated,
    ).toBe(true);
    expect(
      queryClient.getQueryState(applicationKeys.history(acme.id))
        ?.isInvalidated,
    ).toBe(true);
  });

  it('marks the cached application stale after its own last move, while a move of another card still saves', async () => {
    const lumoSave = gate();
    const { queryClient, move } = await renderMove({
      applications: [acmeDetail, lumoDetail],
    });
    server.use(
      http.patch(MOVE_URL, async ({ params }) => {
        if (params.id === lumo.id) await lumoSave.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ id: lumo.id, company: lumo.company, status: 'offer', position: 0 });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.detail(acme.id))
          ?.isInvalidated,
      ).toBe(true),
    );
    expect(queryClient.isMutating()).toBe(1);
    lumoSave.open();
  });

  it('does not cancel a first load of the history when the card moves', async () => {
    const { queryClient, move } = await renderMove({
      applications: [acmeDetail],
    });
    const historyLoad = gate();
    let aborted = false;
    const history = queryClient.fetchQuery<ApplicationHistory>({
      queryKey: applicationKeys.history(acme.id),
      queryFn: async ({ signal }) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        await historyLoad.opened;
        return { items: [] };
      },
    });
    server.use(moveSucceeds());

    move(acmeToScreening);
    historyLoad.open();

    await expect(history).resolves.toEqual({ items: [] });
    expect(aborted).toBe(false);
  });
});

describe('useMoveApplication when an earlier move knew no start value', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('restores the stage the newer move knew when the earlier move had none', async () => {
    const save = gate();
    const { queryClient, move, cachedApplication } = renderMoveWithoutBoard([]);
    server.use(moveFails(() => save.opened));

    // The application is not cached when the first move starts, so it knows no stage.
    move(acmeToScreening);
    queryClient.setQueryData(applicationKeys.detail(acme.id), acmeDetail);
    move({ ...acmeToScreening, status: 'offer' });
    expect(cachedApplication(acme.id)?.status).toBe('offer');

    save.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(cachedApplication(acme.id)).toEqual(acmeDetail);
  });

  it('restores the place the newer move knew when the earlier move had none', async () => {
    const save = gate();
    const { queryClient, move, cached } = renderMoveWithoutBoard([]);
    server.use(moveFails(() => save.opened));

    // The board is not cached when the first move starts, so it knows no place.
    move(acmeToScreening);
    queryClient.setQueryData(applicationKeys.board(), sampleBoard());
    move({ ...acmeToScreening, status: 'offer' });

    save.open();
    expect(
      await screen.findByText(
        "The save to Offer failed, so it's back in Applied.",
      ),
    ).toBeInTheDocument();
    expect(cached()).toEqual(sampleBoard());
  });
});

describe('useMoveApplication failure text, refetches and queued moves', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names no previous stage when the board and the cached application show different stages', async () => {
    const { move } = await renderMove({
      applications: [{ ...acmeDetail, status: 'interview' }],
    });
    server.use(moveFails());

    move(acmeToScreening);

    expect(
      await screen.findByText('The save to Screening failed.'),
    ).toBeInTheDocument();
  });

  it('names no previous stage when the board has moved the card and the cached application shows another stage', async () => {
    const { queryClient, move } = await renderMove({
      applications: [{ ...acmeDetail, status: 'applied' }],
    });
    // A fresh board: the card is in Interview, while the cached application still says Applied.
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({ interview: [acme], screening: [birchway] }),
    );
    server.use(moveFails());

    move({ ...acmeToScreening, status: 'screening' });

    expect(
      await screen.findByText('The save to Screening failed.'),
    ).toBeInTheDocument();
  });

  it('names no previous stage when the board has the card in the target stage and the cached application differs', async () => {
    const { queryClient, move } = await renderMove({
      applications: [{ ...acmeDetail, status: 'applied' }],
    });
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({ screening: [acme, birchway] }),
    );
    server.use(moveFails());

    move({ ...acmeToScreening, position: 1 });

    expect(
      await screen.findByText('The save to Screening failed.'),
    ).toBeInTheDocument();
  });

  it('keeps the optimistic stage when a detail fetch that was running answers after the move', async () => {
    const answer = gate();
    let started = false;
    const { queryClient, move, cachedApplication } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(moveSucceeds());
    // A load of the application is in flight; its answer shows the stage before the move.
    const running = queryClient
      .fetchQuery({
        queryKey: applicationKeys.detail(acme.id),
        queryFn: async () => {
          started = true;
          await answer.opened;
          return acmeDetail;
        },
      })
      .catch(() => undefined);
    await waitFor(() => expect(started).toBe(true));

    move(acmeToScreening);
    expect(cachedApplication(acme.id)?.status).toBe('screening');
    answer.open();
    await act(() => running);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(cachedApplication(acme.id)?.status).toBe('screening');
  });

  it('reloads the application once, after the last of two queued moves of it', async () => {
    const second = gate();
    let requests = 0;
    const { queryClient, move } = await renderMove({
      applications: [acmeDetail],
    });
    server.use(
      http.patch(MOVE_URL, async () => {
        requests += 1;
        if (requests === 2) await second.opened;
        return HttpResponse.json({});
      }),
    );

    move(acmeToScreening);
    move({ ...acmeToScreening, status: 'offer' });
    // The first move has saved and the second one is still in flight.
    await waitFor(() => expect(requests).toBe(2));
    expect(
      queryClient.getQueryState(applicationKeys.detail(acme.id))?.isInvalidated,
    ).toBe(false);

    second.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(
      queryClient.getQueryState(applicationKeys.detail(acme.id))?.isInvalidated,
    ).toBe(true);
  });
});
