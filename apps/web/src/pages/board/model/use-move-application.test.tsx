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
  type ApplicationStatus,
  type Board,
} from '@/entities/application';
import { endSession } from '@/entities/session';
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
  MOVE_URL,
  moveFails,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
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

/** Renders the hook next to a loaded board, as the board page does, and counts the board loads. */
async function renderMove() {
  let boardLoads = 0;
  server.use(
    boardReturns(sampleBoard(), () => {
      boardLoads += 1;
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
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
    moveState: (id: string) => result.current.moveStates.get(id),
    boardLoads: () => boardLoads,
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
