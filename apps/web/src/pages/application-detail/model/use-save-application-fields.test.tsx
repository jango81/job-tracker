import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applicationKeys,
  applicationWriteKeys,
  type Application,
  type Board,
  type BoardCard,
} from '@/entities/application';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import {
  APPLICATION_URL,
  buildApplication,
} from '../../../../test/msw/handlers/application';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import {
  useSaveApplicationFields,
  type SaveFieldsConfig,
  type SavePatch,
} from './use-save-application-fields';
import { useSaveNextStep, type NextStepPatch } from './use-save-next-step';

const APPLICATION_ID = '6d1f0c2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f';
const NEXT_STEP_AT = '2026-11-11T14:00:00.000Z';
const LABEL = 'Technical interview';
const OLD_NOTES = 'Met the recruiter on Monday.';
const NEW_NOTES = 'Follow up after the take-home.';

const APP = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  status: 'interview',
  nextStepAt: NEXT_STEP_AT,
  nextStepLabel: LABEL,
  notes: OLD_NOTES,
});
const CARD = buildBoardCard({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  nextStepAt: NEXT_STEP_AT,
  nextStepLabel: LABEL,
});

const NOTES_SAVE: SaveFieldsConfig<'notes'> = {
  mutationKey: applicationWriteKeys.notes,
  fields: ['notes'],
  failedTitle: "Couldn't save the notes.",
  failedMessage: 'The save failed, so the notes are back as they were.',
  logEvent: 'notes save failed',
};

const NOTES_FAILED_TITLE = "Couldn't save the notes.";
const NEXT_STEP_FAILED_TITLE = "Couldn't save the next step.";

/** What the server holds. A successful PATCH changes it, and the reads after a save answer from it. */
let serverApp: Application;
let serverBoard: Board;

/** Answers the PATCH requests in order; the answers list runs out into `ok`. */
function servePatches(
  answers: ('ok' | 'fail')[],
  hold?: Promise<void>,
): SavePatch<'notes' | 'nextStepAt' | 'nextStepLabel'>[] {
  const bodies: SavePatch<'notes' | 'nextStepAt' | 'nextStepLabel'>[] = [];
  server.use(
    http.patch(APPLICATION_URL, async ({ request }) => {
      const body = (await request.json()) as SavePatch<
        'notes' | 'nextStepAt' | 'nextStepLabel'
      >;
      bodies.push(body);
      if (bodies.length === 1) await hold;
      if ((answers.shift() ?? 'ok') === 'fail') {
        return unavailableResponse(new URL(request.url).pathname);
      }
      serverApp = { ...serverApp, ...body };
      return HttpResponse.json(serverApp);
    }),
  );
  return bodies;
}

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** The notes hook and the next step hook of one application, mounted together as the detail page does. */
function renderSavers(
  notesConfig: SaveFieldsConfig<'notes'> = NOTES_SAVE,
  cachedDetail = true,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (cachedDetail) {
    queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), APP);
  }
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
      notes: useSaveApplicationFields(APPLICATION_ID, notesConfig),
      nextStep: useSaveNextStep(APPLICATION_ID),
    }),
    { wrapper },
  );
  return {
    queryClient,
    saveNotes: (patch: SavePatch<'notes'>) =>
      act(() => result.current.notes.save(patch)),
    saveNextStep: (patch: NextStepPatch) =>
      act(() => result.current.nextStep.save(patch)),
    cachedApp: () =>
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      ),
    cachedCard: (): BoardCard | undefined =>
      queryClient
        .getQueryData<Board>(applicationKeys.board())
        ?.columns.flatMap((column) => column.cards)
        .find((card) => card.id === APPLICATION_ID),
  };
}

describe('useSaveApplicationFields', () => {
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
    vi.restoreAllMocks();
  });

  it('writes notes to the detail at once and leaves the board card without a notes key', async () => {
    const hold = gate();
    const bodies = servePatches(['ok'], hold.opened);
    const { queryClient, saveNotes, cachedApp, cachedCard } = renderSavers();

    saveNotes({ notes: NEW_NOTES });

    expect(cachedApp()?.notes).toBe(NEW_NOTES);
    expect(cachedCard()).toStrictEqual(CARD);
    expect(cachedCard()).not.toHaveProperty('notes');
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ notes: NEW_NOTES });

    hold.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()?.notes).toBe(NEW_NOTES);
    expect(cachedCard()).not.toHaveProperty('notes');
  });

  it('restores the notes in the detail when the save fails, and leaves the board card alone', async () => {
    const hold = gate();
    servePatches(['fail'], hold.opened);
    const { queryClient, saveNotes, cachedApp, cachedCard } = renderSavers();

    saveNotes({ notes: NEW_NOTES });
    expect(cachedApp()?.notes).toBe(NEW_NOTES);
    hold.open();

    expect(await screen.findByText(NOTES_FAILED_TITLE)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()?.notes).toBe(OLD_NOTES);
    expect(cachedCard()).toStrictEqual(CARD);
    expect(cachedCard()).not.toHaveProperty('notes');
  });

  it('offers Retry for a failed save when a later save of another kind waits', async () => {
    const hold = gate();
    const bodies = servePatches(['fail', 'ok'], hold.opened);
    const { queryClient, saveNotes, saveNextStep, cachedApp } = renderSavers();

    saveNotes({ notes: NEW_NOTES });
    saveNextStep({ nextStepLabel: 'Call back' });
    await waitFor(() => expect(bodies).toHaveLength(1));
    hold.open();

    expect(await screen.findByText(NOTES_FAILED_TITLE)).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Retry' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(bodies).toStrictEqual([
      { notes: NEW_NOTES },
      { nextStepLabel: 'Call back' },
    ]);
    expect(screen.queryByText(NEXT_STEP_FAILED_TITLE)).toBeNull();
    // Each kind rolls back only its own fields: the notes return, the next step keeps its saved value.
    expect(cachedApp()?.notes).toBe(OLD_NOTES);
    expect(cachedApp()?.nextStepLabel).toBe('Call back');
  });

  it('restores nothing and shows no toast for a failed notes save when no detail is cached', async () => {
    servePatches(['fail']);
    const { queryClient, saveNotes, cachedApp } = renderSavers(
      NOTES_SAVE,
      false,
    );

    saveNotes({ notes: NEW_NOTES });

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedApp()).toBeUndefined();
    expect(screen.queryByText(NOTES_FAILED_TITLE)).toBeNull();
  });

  it('keeps the failure toast for the configured duration', async () => {
    servePatches(['fail']);
    const { saveNotes } = renderSavers({
      ...NOTES_SAVE,
      failureToastDuration: 100,
    });

    saveNotes({ notes: NEW_NOTES });

    expect(await screen.findByText(NOTES_FAILED_TITLE)).toBeInTheDocument();
    // The default error toast stays for 8 s; the configured 100 ms is what closes it here.
    await waitFor(
      () => expect(screen.queryByText(NOTES_FAILED_TITLE)).toBeNull(),
      { timeout: 3000 },
    );
  });
});
