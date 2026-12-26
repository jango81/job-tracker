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
  applicationWriteKeys,
  useApplicationLoad,
  useBoard,
  type Application,
  type Board,
} from '@/entities/application';
import { useMoveApplication } from '@/features/move-application';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import {
  APPLICATION_URL,
  buildApplication,
  updateNotFound,
  updateUnreachable,
} from '../../../../test/msw/handlers/application';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  buildBoard,
  buildBoardCard,
  MOVE_URL,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { endTokenSession } from '@/shared/api';
import { useSaveNotes, type NotesPatch } from './use-save-notes';

const APPLICATION_ID = '7e2a4c1b-5d3f-4a6e-9b8c-1d0e2f3a4b5c';
const OLD_NOTES = 'Met the recruiter.';
const FAILED_TITLE = "Couldn't save the notes.";
const FAILED_TEXT = 'The save failed, so the notes are back as they were.';
const GONE_TEXT = 'This application no longer exists.';
const NETWORK_TEXT =
  'Could not reach the server. Check your connection and try again.';

const APP = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  status: 'interview',
  notes: OLD_NOTES,
});
const CARD = buildBoardCard({ id: APPLICATION_ID, company: 'Lumo Health' });

/** What the server holds: a successful `PATCH` changes it, and the reads answer from it. */
let serverApp: Application;
let serverBoard: Board;

type Answer = 'ok' | 'fail' | 'gone';

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/**
 * Serves every `PATCH` of the application: the bodies are recorded, the answers come in order (`ok`
 * once the list runs out), and the first request waits for `hold` when one is given.
 */
function servePatches({
  answers = [],
  hold,
}: { answers?: Answer[]; hold?: Promise<void> } = {}) {
  const bodies: NotesPatch[] = [];
  server.use(
    http.patch(APPLICATION_URL, async ({ request }) => {
      const body = (await request.json()) as NotesPatch;
      bodies.push(body);
      if (bodies.length === 1) await hold;
      const answer = answers.shift() ?? 'ok';
      const pathname = new URL(request.url).pathname;
      if (answer === 'gone') {
        return problemResponse(404, 'application-not-found', pathname);
      }
      if (answer === 'fail') return unavailableResponse(pathname);
      serverApp = { ...serverApp, ...body };
      return HttpResponse.json(serverApp);
    }),
  );
  return bodies;
}

function renderNotes() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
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
    () => ({
      ...useSaveNotes(APPLICATION_ID),
      ...useMoveApplication(),
      board: useBoard(),
      detail: useApplicationLoad(APPLICATION_ID),
    }),
    { wrapper },
  );
  return {
    queryClient,
    save: (notes: string | null) => act(() => result.current.save({ notes })),
    move: (status: Application['status']) =>
      act(() =>
        result.current.move({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          status,
          position: 0,
        }),
      ),
    cachedNotes: () =>
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.notes,
    cachedCard: () =>
      queryClient
        .getQueryData<Board>(applicationKeys.board())
        ?.columns.flatMap((column) => column.cards)
        .find((card) => card.id === APPLICATION_ID),
  };
}

/** The Retry button of the failure toast, once the pointer can reach it (see the next step tests). */
async function findRetry() {
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: /Notifications/ }),
    ).not.toHaveStyle({ pointerEvents: 'none' }),
  );
  return retry;
}

describe('useSaveNotes', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    serverApp = APP;
    serverBoard = buildBoard({ interview: [CARD] });
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.json({ ...serverApp, contacts: [] }),
      ),
      http.get(BOARD_URL, () => HttpResponse.json(serverBoard)),
    );
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends exactly the notes, and shows them in the detail at once, without a notes field on the card', async () => {
    const hold = gate();
    const bodies = servePatches({ hold: hold.opened });
    const { queryClient, save, cachedNotes, cachedCard } = renderNotes();

    save('Ask about the team');

    expect(cachedNotes()).toBe('Ask about the team');
    expect(cachedCard()).not.toHaveProperty('notes');
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ notes: 'Ask about the team' });

    hold.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedNotes()).toBe('Ask about the team');
  });

  it('sends a cleared note as null', async () => {
    const bodies = servePatches();
    const { queryClient, save, cachedNotes } = renderNotes();

    save(null);

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([{ notes: null }]);
    expect(cachedNotes()).toBeNull();
  });

  it('puts the old notes back and shows the failure when the save fails, and Retry sends the same notes again', async () => {
    const user = userEvent.setup();
    const bodies = servePatches({ answers: ['fail'] });
    const { queryClient, save, cachedNotes } = renderNotes();

    save('Ask about the team');
    const retry = await findRetry();
    expect(screen.getByText(FAILED_TITLE)).toBeInTheDocument();
    expect(screen.getByText(FAILED_TEXT)).toBeInTheDocument();
    expect(cachedNotes()).toBe(OLD_NOTES);

    await user.click(retry);

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([
      { notes: 'Ask about the team' },
      { notes: 'Ask about the team' },
    ]);
    expect(cachedNotes()).toBe('Ask about the team');
    expect(screen.queryByText(FAILED_TITLE)).toBeNull();
  });

  it('returns the notes to the value before the first of two quick saves when both fail', async () => {
    const hold = gate();
    servePatches({ answers: ['fail', 'fail'], hold: hold.opened });
    const { queryClient, save, cachedNotes } = renderNotes();

    save('First text');
    save('Second text');
    hold.open();

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedNotes()).toBe(OLD_NOTES);
  });

  it('keeps a stage moved while the notes save was held, and puts back only the notes', async () => {
    const hold = gate();
    // The server holds the moved stage, so the reads after the last write answer with it.
    serverApp = { ...APP, status: 'offer' };
    serverBoard = buildBoard({ offer: [CARD] });
    servePatches({ answers: ['fail'], hold: hold.opened });
    server.use(moveSucceeds());
    const { queryClient, save, move, cachedNotes } = renderNotes();

    save('Ask about the team');
    move('offer');
    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.status,
    ).toBe('offer');
    hold.open();

    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedNotes()).toBe(OLD_NOTES);
    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.status,
    ).toBe('offer');
  });

  it('marks the contact list stale when a stage move settles while a notes save waits', async () => {
    const moveHold = gate();
    const notesHold = gate();
    serverApp = { ...APP, status: 'offer' };
    serverBoard = buildBoard({ offer: [CARD] });
    servePatches({ hold: notesHold.opened });
    server.use(
      http.patch(MOVE_URL, async () => {
        await moveHold.opened;
        return HttpResponse.json({});
      }),
    );
    const { queryClient, save, move } = renderNotes();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());

    move('offer');
    save('Ask about the team');
    moveHold.open();

    // The move has settled and the notes save is still waiting for its answer. The board reload is
    // held back by the notes save, but the contact list must not be.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
      ).toBe(true),
    );
    expect(
      queryClient.isMutating({ mutationKey: applicationWriteKeys.notes }),
    ).toBe(1);
    expect(
      queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
    ).toBe(false);

    notesHold.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it('says the application no longer exists, without Retry, when it was deleted', async () => {
    server.use(updateNotFound());
    const { queryClient, save } = renderNotes();

    save('Ask about the team');

    expect(await screen.findByText(GONE_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('fails at once without a connection, and puts the notes back', async () => {
    onlineManager.setOnline(false);
    server.use(updateUnreachable());
    const { save, cachedNotes } = renderNotes();

    save('Ask about the team');

    expect(await screen.findByText(NETWORK_TEXT)).toBeInTheDocument();
    expect(cachedNotes()).toBe(OLD_NOTES);
  });

  it('changes nothing when the session ended before the save failed', async () => {
    const hold = gate();
    servePatches({ answers: ['fail'], hold: hold.opened });
    const { queryClient, save, cachedNotes } = renderNotes();

    save('Ask about the team');
    const [mutation] = queryClient.getMutationCache().getAll();
    const nextApplication = buildApplication({
      id: APPLICATION_ID,
      company: 'Other user company',
      notes: 'Other user notes',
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
    expect(cachedNotes()).toBe('Other user notes');
    expect(screen.queryByText(FAILED_TITLE)).toBeNull();
  });

  it('reloads the board and the application once, after the last of two waiting saves', async () => {
    const first = gate();
    const second = gate();
    let patches = 0;
    let boardReads = 0;
    let detailReads = 0;
    server.use(
      http.get(BOARD_URL, () => {
        boardReads += 1;
        return HttpResponse.json(serverBoard);
      }),
      http.get(APPLICATION_URL, () => {
        detailReads += 1;
        return HttpResponse.json({ ...serverApp, contacts: [] });
      }),
      http.patch(APPLICATION_URL, async ({ request }) => {
        patches += 1;
        const body = (await request.json()) as NotesPatch;
        if (patches === 1) await first.opened;
        if (patches === 2) await second.opened;
        serverApp = { ...serverApp, ...body };
        return HttpResponse.json(serverApp);
      }),
    );
    const { queryClient, save } = renderNotes();

    save('One');
    save('Two');
    first.open();
    await waitFor(() => expect(patches).toBe(2));
    expect(boardReads).toBe(0);
    expect(detailReads).toBe(0);

    second.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(boardReads).toBe(1));
    await waitFor(() => expect(detailReads).toBe(1));
  });

  it('keeps the failure toast until it is dismissed, because Retry still holds the text', async () => {
    servePatches({ answers: ['fail'] });
    const { save } = renderNotes();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    save('Ask about the team');
    expect(await screen.findByText(FAILED_TITLE)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(screen.getByText(FAILED_TITLE)).toBeInTheDocument();
  });
});
