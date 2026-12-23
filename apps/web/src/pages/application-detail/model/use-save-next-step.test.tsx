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
  type Application,
  type Board,
} from '@/entities/application';
import { useMoveApplication } from '@/features/move-application';
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import {
  APPLICATION_URL,
  buildApplication,
} from '../../../../test/msw/handlers/application';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  buildBoard,
  buildBoardCard,
  moveFails,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { useSaveNextStep, type NextStepPatch } from './use-save-next-step';

const APPLICATION_ID = '6d1f0c2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f';
const NEXT_STEP_AT = '2026-11-11T14:00:00.000Z';
const LABEL = 'Technical interview';

const APP = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  status: 'interview',
  nextStepAt: NEXT_STEP_AT,
  nextStepLabel: LABEL,
});
const CARD = buildBoardCard({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  nextStepAt: NEXT_STEP_AT,
  nextStepLabel: LABEL,
});
const CLEARED: NextStepPatch = { nextStepAt: null, nextStepLabel: null };
const NEXT_DATE = new Date(2026, 10, 20, 9, 0).toISOString();

const FAILED_TITLE = "Couldn't save the next step.";
const FAILED_TEXT = 'The save failed, so the next step is back as it was.';
const NETWORK_TEXT =
  'Could not reach the server. Check your connection and try again.';

/**
 * What the server holds. A successful PATCH changes it, and the reads after a save answer from it, so
 * a reload after the last write shows the server's truth, as in the real app.
 */
let serverApp: Application;
let serverBoard: Board;
let serverGone: boolean;

type Answer = 'ok' | 'fail' | 'gone';

function answerWith(answer: Answer, pathname: string): Response {
  if (answer === 'gone') {
    return problemResponse(404, 'application-not-found', pathname);
  }
  return unavailableResponse(pathname);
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
 * Serves every `PATCH` of the application: the body is recorded, the answers come in order (`ok` when
 * the list runs out), and the first request waits for `hold` when one is given.
 */
function servePatches({
  answers = [],
  hold,
}: { answers?: Answer[]; hold?: Promise<void> } = {}) {
  const bodies: NextStepPatch[] = [];
  server.use(
    http.patch(APPLICATION_URL, async ({ request }) => {
      const body = (await request.json()) as NextStepPatch;
      bodies.push(body);
      if (bodies.length === 1) await hold;
      const answer = answers.shift() ?? 'ok';
      if (answer === 'ok') {
        serverApp = { ...serverApp, ...body };
        serverBoard = patchServerCard(body);
        return HttpResponse.json(serverApp);
      }
      if (answer === 'gone') serverGone = true;
      return answerWith(answer, new URL(request.url).pathname);
    }),
  );
  return bodies;
}

function patchServerCard(body: NextStepPatch): Board {
  return {
    columns: serverBoard.columns.map((column) => ({
      ...column,
      cards: column.cards.map((card) =>
        card.id === APPLICATION_ID ? { ...card, ...body } : card,
      ),
    })),
  };
}

function renderSave() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), APP);
  queryClient.setQueryData(applicationKeys.board(), serverBoard);
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({ ...useSaveNextStep(APPLICATION_ID), ...useMoveApplication() }),
    { wrapper },
  );
  return {
    queryClient,
    save: (patch: NextStepPatch) => act(() => result.current.save(patch)),
    move: (status: Application['status']) =>
      act(() =>
        result.current.move({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          status,
          position: 0,
        }),
      ),
    cachedApp: () =>
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      ),
    cachedBoard: () => queryClient.getQueryData<Board>(applicationKeys.board()),
  };
}

function cachedCard(board: Board | undefined) {
  return board?.columns
    .flatMap((column) => column.cards)
    .find((card) => card.id === APPLICATION_ID);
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

describe('useSaveNextStep', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    serverApp = APP;
    serverBoard = buildBoard({ interview: [CARD] });
    serverGone = false;
    server.use(
      http.get(APPLICATION_URL, ({ request }) =>
        serverGone
          ? problemResponse(
              404,
              'application-not-found',
              new URL(request.url).pathname,
            )
          : HttpResponse.json({ ...serverApp, contacts: [] }),
      ),
      http.get(BOARD_URL, () => HttpResponse.json(serverBoard)),
    );
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('sends only the given next step fields, and shows them in the detail and on the board at once', async () => {
    const hold = gate();
    const bodies = servePatches({ hold: hold.opened });
    const { queryClient, save, cachedApp, cachedBoard } = renderSave();

    save(CLEARED);

    expect(cachedApp()).toMatchObject({ ...CLEARED, status: 'interview' });
    expect(cachedCard(cachedBoard())).toMatchObject(CLEARED);
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ nextStepAt: null, nextStepLabel: null });

    hold.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()).toMatchObject(CLEARED);
    expect(cachedCard(cachedBoard())).toMatchObject(CLEARED);
  });

  it('puts back only the next step fields when the save fails, and keeps a stage moved meanwhile', async () => {
    serverApp = { ...APP, status: 'offer' };
    servePatches({ answers: ['fail'] });
    const { queryClient, save, cachedApp } = renderSave();
    queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), {
      ...APP,
      status: 'offer',
    });

    save(CLEARED);

    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()).toMatchObject({
      status: 'offer',
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: LABEL,
    });
    expect(
      cachedCard(queryClient.getQueryData<Board>(applicationKeys.board())),
    ).toMatchObject({ nextStepAt: NEXT_STEP_AT, nextStepLabel: LABEL });
  });

  it('offers Retry, and Retry sends the same value again until it saves', async () => {
    const user = userEvent.setup();
    const bodies = servePatches({ answers: ['fail'] });
    const { queryClient, save, cachedApp } = renderSave();

    save(CLEARED);
    const retry = await findRetry();
    await user.click(retry);

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([CLEARED, CLEARED]);
    expect(cachedApp()).toMatchObject(CLEARED);
    expect(screen.queryByText(FAILED_TITLE)).toBeNull();
  });

  it('says the application no longer exists, without Retry, when it was deleted', async () => {
    servePatches({ answers: ['gone'] });
    const { queryClient, save } = renderSave();

    save(CLEARED);

    expect(
      await screen.findByText('This application no longer exists.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
  });

  it('puts back the label that a failed save cleared, and keeps the date that a later save sent', async () => {
    const hold = gate();
    const bodies = servePatches({ answers: ['fail', 'ok'], hold: hold.opened });
    const { queryClient, save, cachedApp, cachedBoard } = renderSave();

    save(CLEARED);
    save({ nextStepAt: NEXT_DATE });
    await waitFor(() => expect(bodies).toHaveLength(1));
    hold.open();

    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();
    // The later save still waits for the answer of the failed one, so it cannot be retried from here.
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([CLEARED, { nextStepAt: NEXT_DATE }]);
    expect(cachedApp()).toMatchObject({
      nextStepAt: NEXT_DATE,
      nextStepLabel: LABEL,
    });
    expect(cachedCard(cachedBoard())).toMatchObject({
      nextStepAt: NEXT_DATE,
      nextStepLabel: LABEL,
    });
  });

  it('puts back both fields that two saves cleared or changed, when both fail', async () => {
    const hold = gate();
    const bodies = servePatches({
      answers: ['fail', 'fail'],
      hold: hold.opened,
    });
    const { queryClient, save, cachedApp, cachedBoard } = renderSave();

    save(CLEARED);
    save({ nextStepAt: NEXT_DATE });
    await waitFor(() => expect(bodies).toHaveLength(1));
    hold.open();

    // Each failed save that puts a field back shows its own toast.
    expect(await screen.findAllByText(FAILED_TITLE)).not.toHaveLength(0);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([CLEARED, { nextStepAt: NEXT_DATE }]);
    expect(cachedApp()).toMatchObject({
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: LABEL,
    });
    expect(cachedCard(cachedBoard())).toMatchObject({
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: LABEL,
    });
  });

  it('returns the label to the value before the first of two quick saves when both fail', async () => {
    const hold = gate();
    const bodies = servePatches({
      answers: ['fail', 'fail'],
      hold: hold.opened,
    });
    const { queryClient, save, cachedApp } = renderSave();

    save({ nextStepLabel: 'Call back' });
    save({ nextStepLabel: 'Send thanks' });

    expect(cachedApp()?.nextStepLabel).toBe('Send thanks');
    await waitFor(() => expect(bodies).toHaveLength(1));
    hold.open();

    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([
      { nextStepLabel: 'Call back' },
      { nextStepLabel: 'Send thanks' },
    ]);
    expect(cachedApp()?.nextStepLabel).toBe(LABEL);
    expect(cachedApp()?.nextStepAt).toBe(NEXT_STEP_AT);
  });

  it('keeps the stage of a move that was saved before a failing next step save', async () => {
    serverApp = { ...APP, status: 'offer' };
    serverBoard = buildBoard({ offer: [CARD] });
    server.use(moveSucceeds());
    servePatches({ answers: ['fail'] });
    const { queryClient, move, save, cachedApp } = renderSave();
    queryClient.setQueryData(applicationKeys.board(), serverBoard);

    move('offer');
    save(CLEARED);

    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()).toMatchObject({
      status: 'offer',
      nextStepLabel: LABEL,
    });
    expect(
      queryClient
        .getQueryData<Board>(applicationKeys.board())
        ?.columns.find((column) => column.status === 'offer')?.cards,
    ).toEqual([
      expect.objectContaining({ id: APPLICATION_ID, nextStepLabel: LABEL }),
    ]);
  });

  it('saves the next step of a save that waits behind a failed stage move, and leaves the stage as it was', async () => {
    server.use(moveFails());
    servePatches();
    const { queryClient, move, save, cachedApp } = renderSave();

    move('offer');
    save(CLEARED);

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()).toMatchObject({
      status: 'interview',
      ...CLEARED,
    });
    expect(serverApp).toMatchObject(CLEARED);
  });

  it('changes nothing when the session ended before the save failed', async () => {
    const hold = gate();
    const bodies = servePatches({ answers: ['fail'], hold: hold.opened });
    const { queryClient, save, cachedApp } = renderSave();

    save(CLEARED);
    await waitFor(() => expect(bodies).toHaveLength(1));
    const [mutation] = queryClient.getMutationCache().getAll();

    // The next user's application is in the cache when the answer arrives.
    const nextApplication = buildApplication({
      id: APPLICATION_ID,
      company: 'Other user company',
      status: 'wishlist',
    });
    act(() => {
      endTokenSession();
      queryClient.setQueryData(
        applicationKeys.detail(APPLICATION_ID),
        nextApplication,
      );
    });
    hold.open();
    await waitFor(() => expect(mutation?.state.status).toBe('error'));

    expect(cachedApp()).toEqual(nextApplication);
    expect(screen.queryByText(FAILED_TITLE)).toBeNull();
  });

  it('does not retry an earlier save once a newer save of the application has been made', async () => {
    const user = userEvent.setup();
    const bodies = servePatches({ answers: ['fail', 'ok'] });
    const { queryClient, save, cachedApp } = renderSave();

    save({ nextStepLabel: 'Call back' });
    const retry = await findRetry();
    save(CLEARED);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    await user.click(retry);

    expect(queryClient.isMutating()).toBe(0);
    expect(bodies).toStrictEqual([{ nextStepLabel: 'Call back' }, CLEARED]);
    expect(cachedApp()).toMatchObject(CLEARED);
  });

  it('fails at once without a connection, and puts the fields back', async () => {
    onlineManager.setOnline(false);
    server.use(http.patch(APPLICATION_URL, () => HttpResponse.error()));
    const { save, cachedApp } = renderSave();

    save(CLEARED);

    expect(await screen.findByText(NETWORK_TEXT)).toBeInTheDocument();
    expect(cachedApp()).toMatchObject({
      nextStepAt: NEXT_STEP_AT,
      nextStepLabel: LABEL,
    });
    expect(screen.queryByText(FAILED_TEXT)).toBeNull();
  });
});
