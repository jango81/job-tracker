import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applicationKeys,
  useApplicationLoad,
  type ApplicationDetail,
  type Board,
  type CreateRecruiterContactBody,
  type RecruiterContact,
} from '@/entities/application';
import { useMoveApplication } from '@/features/move-application';
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import {
  APPLICATION_URL,
  buildApplication,
  buildContact,
  CONTACTS_URL,
  updateContactSucceeds,
} from '../../../../test/msw/handlers/application';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import {
  buildBoard,
  buildBoardCard,
  MOVE_URL,
} from '../../../../test/msw/handlers/board';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { useSaveContact } from './use-save-contact';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const CONTACT_ID = '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d';
const DETAIL_PATH = `/api/v1/applications/${APPLICATION_ID}`;
const BODY: CreateRecruiterContactBody = {
  name: 'Jane Recruiter',
  email: 'jane.recruiter@example.com',
  phone: null,
  profileUrl: null,
  note: null,
};

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** The contacts the server holds: a successful save adds to them, and the detail reads answer from them. */
let serverContacts: RecruiterContact[] = [];

/**
 * Serves the detail reads from the server's contacts. With `readHold`, the second read waits for it and
 * answers with the contacts it saw before any save; with `reloadFails`, the reads after it fail, so
 * only the cached write can show a new contact.
 */
function serveDetail({
  readHold,
  reloadFails = false,
}: { readHold?: Promise<void>; reloadFails?: boolean } = {}) {
  serverContacts = [];
  let reads = 0;
  server.use(
    http.get(APPLICATION_URL, async () => {
      reads += 1;
      if (reads === 2 && readHold !== undefined) {
        await readHold;
        return HttpResponse.json({
          ...buildApplication({ id: APPLICATION_ID }),
          contacts: [],
        });
      }
      if (reads >= 3 && reloadFails) {
        return unavailableResponse(DETAIL_PATH);
      }
      return HttpResponse.json({
        ...buildApplication({ id: APPLICATION_ID }),
        contacts: serverContacts,
      });
    }),
  );
  return {
    reads: () => reads,
  };
}

/**
 * Answers `POST /applications/:id/contacts` with a saved contact. `beforeAnswer` runs first, and can hold
 * the answer open.
 */
function savesContacts(
  beforeAnswer?: (body: CreateRecruiterContactBody) => Promise<void> | void,
) {
  server.use(
    http.post(CONTACTS_URL, async ({ request }) => {
      const body = (await request.json()) as CreateRecruiterContactBody;
      await beforeAnswer?.(body);
      const contact = buildContact({
        ...body,
        createdAt: '2026-11-08T09:00:00.000Z',
      });
      serverContacts = [...serverContacts, contact];
      return HttpResponse.json(contact, { status: 201 });
    }),
  );
}

function renderSave(seed?: (queryClient: QueryClient) => void) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  seed?.(queryClient);
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  }
  const hook = renderHook(
    () => ({
      save: useSaveContact(),
      move: useMoveApplication(),
      detail: useApplicationLoad(APPLICATION_ID),
    }),
    { wrapper: Wrapper },
  );
  return { queryClient, ...hook };
}

function cachedContactNames(queryClient: QueryClient): string[] | undefined {
  return queryClient
    .getQueryData<ApplicationDetail>(applicationKeys.detail(APPLICATION_ID))
    ?.contacts.map((contact) => contact.name);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSaveContact', () => {
  it('writes the saved contact into the cached detail, then loads the application again', async () => {
    const detail = serveDetail();
    savesContacts();
    const { queryClient, result } = renderSave();
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );

    await act(async () => {
      await result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: BODY,
      });
    });

    expect(cachedContactNames(queryClient)).toEqual(['Jane Recruiter']);
    await waitFor(() => expect(detail.reads()).toBe(2));
    await waitFor(() =>
      expect(result.current.detail.application?.contacts).toHaveLength(1),
    );
  });

  it('marks the contact list stale after a contact is added', async () => {
    serveDetail();
    savesContacts();
    const { queryClient, result } = renderSave((client) => {
      client.setQueryData(applicationKeys.contacts(), buildContactList());
    });
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );

    await act(async () => {
      await result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: BODY,
      });
    });

    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('marks the contact list stale after a contact is edited', async () => {
    serveDetail();
    server.use(
      updateContactSucceeds(buildContact({ id: CONTACT_ID, name: 'Jane R.' })),
    );
    const { queryClient, result } = renderSave((client) => {
      client.setQueryData(applicationKeys.contacts(), buildContactList());
    });
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );

    await act(async () => {
      await result.current.save.mutateAsync({
        kind: 'edit',
        applicationId: APPLICATION_ID,
        contactId: CONTACT_ID,
        body: { name: 'Jane R.' },
      });
    });

    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('logs a failed save with its event and status only, never the contact data', async () => {
    server.use(http.post(CONTACTS_URL, () => unavailableResponse(DETAIL_PATH)));
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const { result } = renderSave();

    await act(async () => {
      await expect(
        result.current.save.mutateAsync({
          kind: 'add',
          applicationId: APPLICATION_ID,
          body: BODY,
        }),
      ).rejects.toThrow();
    });

    expect(errorLog).toHaveBeenCalledWith(
      'contact save failed',
      expect.objectContaining({ status: 503 }),
    );
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain('Jane Recruiter');
    expect(logged).not.toContain('jane.recruiter@example.com');
  });

  it('changes nothing when the save answers after the session has ended', async () => {
    const hold = gate();
    savesContacts(() => hold.opened);
    const detail = serveDetail();
    const { queryClient, result } = renderSave();
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: BODY,
      });
    });
    endTokenSession();
    hold.open();
    await act(async () => {
      await pending.catch(() => undefined);
    });

    expect(cachedContactNames(queryClient)).toEqual([]);
    expect(detail.reads()).toBe(1);
  });

  it('keeps the contact when a load that started before the saves answers after the first one', async () => {
    const staleRead = gate();
    const first = gate();
    const second = gate();
    serveDetail({ readHold: staleRead.opened, reloadFails: true });
    savesContacts(async (body) => {
      await (body.name === 'First' ? first.opened : second.opened);
    });
    const { queryClient, result } = renderSave();
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );
    // A load starts and is held; its answer would not have the contact the saves add.
    const heldLoad = queryClient.refetchQueries({
      queryKey: applicationKeys.detail(APPLICATION_ID),
    });
    // The second save waits behind the first, so the first one does not load the application again.
    let firstSave: Promise<unknown> = Promise.resolve();
    let secondSave: Promise<unknown> = Promise.resolve();
    act(() => {
      firstSave = result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: { ...BODY, name: 'First' },
      });
      secondSave = result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: { ...BODY, name: 'Second' },
      });
    });
    await act(async () => {
      first.open();
      await firstSave;
    });

    staleRead.open();
    await heldLoad;

    expect(cachedContactNames(queryClient)).toEqual(['First']);
    second.open();
    await act(async () => {
      await secondSave;
    });
  });

  it('waits behind a running stage move, and keeps the change the move made to its card', async () => {
    const moveHold = gate();
    const saved: string[] = [];
    serveDetail();
    server.use(
      http.patch(MOVE_URL, async () => {
        await moveHold.opened;
        return HttpResponse.json({});
      }),
    );
    savesContacts((body) => {
      saved.push(body.name);
    });
    const board: Board = buildBoard({
      applied: [
        buildBoardCard({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          contactCount: 0,
        }),
      ],
    });
    const { queryClient, result } = renderSave((client) => {
      client.setQueryData(applicationKeys.board(), board);
    });
    await waitFor(() =>
      expect(result.current.detail.application).toBeDefined(),
    );

    act(() => {
      result.current.move.move({
        id: APPLICATION_ID,
        company: 'Lumo Health',
        status: 'screening',
        position: 0,
      });
    });
    let add: Promise<unknown> = Promise.resolve();
    act(() => {
      add = result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: BODY,
      });
    });
    await waitFor(() => expect(result.current.save.isPending).toBe(true));
    // The move is still running, so the contact request has not gone out yet.
    expect(saved).toEqual([]);

    moveHold.open();
    await act(async () => {
      await add;
    });

    expect(saved).toEqual(['Jane Recruiter']);
    const card = queryClient
      .getQueryData<Board>(applicationKeys.board())
      ?.columns.find((column) =>
        column.cards.some((item) => item.id === APPLICATION_ID),
      );
    expect(card?.status).toBe('screening');
    expect(
      card?.cards.find((item) => item.id === APPLICATION_ID)?.contactCount,
    ).toBe(1);
  });
});
