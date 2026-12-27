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
import { endTokenSession } from '@/shared/api';
import { logger } from '@/shared/lib';
import { ToastProvider } from '@/shared/ui';
import {
  APPLICATION_URL,
  buildApplication,
  buildContact,
  CONTACT_URL,
  CONTACTS_URL,
} from '../../../../test/msw/handlers/application';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import {
  problemResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { useDeleteContact } from './use-delete-contact';
import { useSaveContact } from './use-save-contact';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const DETAIL_PATH = `/api/v1/applications/${APPLICATION_ID}`;
const FIRST = buildContact({
  id: '30000000-0000-4000-8000-0000000000b1',
  name: 'First',
  createdAt: '2026-11-06T10:00:00.000Z',
});
const SECOND = buildContact({
  id: '30000000-0000-4000-8000-0000000000b2',
  name: 'Second',
  createdAt: '2026-11-07T10:00:00.000Z',
});
const THIRD = buildContact({
  id: '30000000-0000-4000-8000-0000000000b3',
  name: 'Third',
  createdAt: '2026-11-08T10:00:00.000Z',
});

/** A promise that the test settles, to hold a request open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** The detail reads answer with the contacts the server holds. `forget` takes a contact off the server. */
function serveDetail(contacts: RecruiterContact[]) {
  let serverContacts = [...contacts];
  let reads = 0;
  server.use(
    http.get(APPLICATION_URL, () => {
      reads += 1;
      return HttpResponse.json({
        ...buildApplication({ id: APPLICATION_ID }),
        contacts: serverContacts,
      });
    }),
  );
  return {
    reads: () => reads,
    forget: (id: string) => {
      serverContacts = serverContacts.filter((contact) => contact.id !== id);
    },
  };
}

function renderDelete(contacts: RecruiterContact[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), {
    ...buildApplication({ id: APPLICATION_ID }),
    contacts,
  } satisfies ApplicationDetail);
  queryClient.setQueryData(
    applicationKeys.board(),
    buildBoard({
      applied: [
        buildBoardCard({ id: APPLICATION_ID, contactCount: contacts.length }),
      ],
    }),
  );
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  }
  const hook = renderHook(
    () => ({
      delete: useDeleteContact(APPLICATION_ID),
      detail: useApplicationLoad(APPLICATION_ID),
    }),
    { wrapper: Wrapper },
  );
  return { queryClient, ...hook };
}

/** Waits until the first load of the application has answered, so no late answer overwrites a write. */
async function settled(
  queryClient: QueryClient,
  result: { current: { detail: { application: unknown } } },
) {
  await waitFor(() => expect(result.current.detail.application).toBeDefined());
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

function cachedNames(queryClient: QueryClient): string[] | undefined {
  return queryClient
    .getQueryData<ApplicationDetail>(applicationKeys.detail(APPLICATION_ID))
    ?.contacts.map((contact) => contact.name);
}

function boardCount(queryClient: QueryClient): number | undefined {
  return queryClient
    .getQueryData<Board>(applicationKeys.board())
    ?.columns.flatMap((column) => column.cards)
    .find((card) => card.id === APPLICATION_ID)?.contactCount;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useDeleteContact', () => {
  it('takes the contact out of the list and the board count at once, and loads the application again after the answer', async () => {
    const hold = gate();
    const detail = serveDetail([FIRST, SECOND]);
    server.use(
      http.delete(CONTACT_URL, async () => {
        await hold.opened;
        detail.forget(FIRST.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { queryClient, result } = renderDelete([FIRST, SECOND]);
    await settled(queryClient, result);

    act(() => {
      result.current.delete.remove(FIRST);
    });

    expect(cachedNames(queryClient)).toEqual(['Second']);
    expect(boardCount(queryClient)).toBe(1);
    hold.open();
    await waitFor(() => expect(detail.reads()).toBe(2));
    await waitFor(() => expect(cachedNames(queryClient)).toEqual(['Second']));
  });

  it('marks the contact list stale after a contact is deleted', async () => {
    serveDetail([FIRST, SECOND]);
    server.use(
      http.delete(CONTACT_URL, () => new HttpResponse(null, { status: 204 })),
    );
    const { queryClient, result } = renderDelete([FIRST, SECOND]);
    await settled(queryClient, result);
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());

    act(() => {
      result.current.delete.remove(FIRST);
    });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
      ).toBe(true),
    );
  });

  it('puts a failed delete back in API order, and the board count of the list as it is now', async () => {
    const { queryClient, result } = renderDelete([FIRST, SECOND, THIRD]);
    serveDetail([FIRST, SECOND, THIRD]);
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(DETAIL_PATH)),
    );
    await settled(queryClient, result);

    // The reload after the failure fails too, so only the rollback can put the row back.
    server.use(
      http.get(APPLICATION_URL, () => unavailableResponse(DETAIL_PATH)),
    );
    await act(async () => {
      result.current.delete.remove(SECOND);
    });

    await waitFor(() =>
      expect(cachedNames(queryClient)).toEqual(['First', 'Second', 'Third']),
    );
    expect(boardCount(queryClient)).toBe(3);
  });

  it('puts back only its own contact when another delete succeeds meanwhile', async () => {
    const { queryClient, result } = renderDelete([FIRST, SECOND, THIRD]);
    const detail = serveDetail([FIRST, SECOND, THIRD]);
    const firstAnswer = gate();
    // The first delete is held and then fails. The third one succeeds; any other request falls through.
    server.use(
      http.delete(CONTACT_URL, async ({ params }) => {
        if (params.contactId !== FIRST.id) return undefined;
        await firstAnswer.opened;
        return unavailableResponse(DETAIL_PATH);
      }),
      http.delete(CONTACT_URL, ({ params }) => {
        if (params.contactId !== THIRD.id) return undefined;
        detail.forget(THIRD.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await settled(queryClient, result);

    // The reloads fail, so only the rollback of the first delete can put its row back.
    server.use(
      http.get(APPLICATION_URL, () => unavailableResponse(DETAIL_PATH)),
    );
    act(() => {
      result.current.delete.remove(FIRST);
      result.current.delete.remove(THIRD);
    });
    expect(cachedNames(queryClient)).toEqual(['Second']);
    firstAnswer.open();

    await waitFor(() =>
      expect(cachedNames(queryClient)).toEqual(['First', 'Second']),
    );
  });

  it('counts a contact that is already gone as deleted, and puts nothing back', async () => {
    const { queryClient, result } = renderDelete([FIRST]);
    const detail = serveDetail([FIRST]);
    server.use(
      http.delete(CONTACT_URL, () =>
        problemResponse(404, 'resource-not-found', DETAIL_PATH),
      ),
    );
    await settled(queryClient, result);
    // The contact was removed on the server by another session; this page still listed it.
    detail.forget(FIRST.id);

    await act(async () => {
      result.current.delete.remove(FIRST);
    });

    await waitFor(() => expect(cachedNames(queryClient)).toEqual([]));
    expect(boardCount(queryClient)).toBe(0);
  });

  it('puts nothing back for a not-found application', async () => {
    const { queryClient, result } = renderDelete([FIRST]);
    serveDetail([FIRST]);
    server.use(
      http.delete(CONTACT_URL, () =>
        problemResponse(404, 'application-not-found', DETAIL_PATH),
      ),
    );
    await settled(queryClient, result);
    server.use(
      http.get(APPLICATION_URL, () =>
        problemResponse(404, 'application-not-found', DETAIL_PATH),
      ),
    );

    await act(async () => {
      result.current.delete.remove(FIRST);
    });

    await waitFor(() => expect(cachedNames(queryClient)).toEqual([]));
  });

  it('changes nothing when the delete fails after the session ended', async () => {
    const hold = gate();
    const { queryClient, result } = renderDelete([FIRST]);
    serveDetail([FIRST]);
    server.use(
      http.delete(CONTACT_URL, async () => {
        await hold.opened;
        return unavailableResponse(DETAIL_PATH);
      }),
    );
    await settled(queryClient, result);

    act(() => {
      result.current.delete.remove(FIRST);
    });
    endTokenSession();
    hold.open();

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(cachedNames(queryClient)).toEqual([]);
  });

  it('logs a failed delete with its event and status, never the contact', async () => {
    const { queryClient, result } = renderDelete([FIRST]);
    serveDetail([FIRST]);
    server.use(
      http.delete(CONTACT_URL, () => unavailableResponse(DETAIL_PATH)),
    );
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
    await settled(queryClient, result);

    await act(async () => {
      result.current.delete.remove(FIRST);
    });

    await waitFor(() =>
      expect(errorLog).toHaveBeenCalledWith(
        'contact delete failed',
        expect.objectContaining({ status: 503 }),
      ),
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('First');
  });

  it('does not bring back a deleted contact when an add that was in flight settles while the delete waits', async () => {
    const addAnswer = gate();
    const deleteAnswer = gate();
    serveDetail([FIRST, SECOND]);
    server.use(
      http.delete(CONTACT_URL, async () => {
        await deleteAnswer.opened;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(CONTACTS_URL, async ({ request }) => {
        const body = (await request.json()) as CreateRecruiterContactBody;
        await addAnswer.opened;
        return HttpResponse.json(
          buildContact({ ...body, createdAt: '2026-11-09T09:00:00.000Z' }),
          {
            status: 201,
          },
        );
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(applicationKeys.detail(APPLICATION_ID), {
      ...buildApplication({ id: APPLICATION_ID }),
      contacts: [FIRST, SECOND],
    } satisfies ApplicationDetail);
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
      );
    }
    const { result } = renderHook(
      () => ({
        save: useSaveContact(),
        delete: useDeleteContact(APPLICATION_ID),
      }),
      { wrapper: Wrapper },
    );
    let add: Promise<unknown> = Promise.resolve();
    act(() => {
      add = result.current.save.mutateAsync({
        kind: 'add',
        applicationId: APPLICATION_ID,
        body: {
          name: 'New Person',
          email: null,
          phone: null,
          profileUrl: null,
          note: null,
        },
      });
    });
    // The delete waits behind the add; its row is already out of the list.
    act(() => {
      result.current.delete.remove(FIRST);
    });
    expect(cachedNames(queryClient)).toEqual(['Second']);

    addAnswer.open();
    await act(async () => {
      await add;
    });

    expect(cachedNames(queryClient)).toEqual(['Second', 'New Person']);
    deleteAnswer.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it('takes a deleted contact out again when a load landed during the delete, and a later write keeps the list from reloading', async () => {
    const firstAnswer = gate();
    const secondAnswer = gate();
    const detail = serveDetail([FIRST, SECOND, THIRD]);
    server.use(
      http.delete(CONTACT_URL, async ({ params }) => {
        const id = String(params.contactId);
        if (id !== FIRST.id) return undefined;
        await firstAnswer.opened;
        detail.forget(FIRST.id);
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(CONTACT_URL, async ({ params }) => {
        const id = String(params.contactId);
        if (id !== SECOND.id) return undefined;
        await secondAnswer.opened;
        detail.forget(SECOND.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { queryClient, result } = renderDelete([FIRST, SECOND, THIRD]);
    await settled(queryClient, result);
    act(() => {
      result.current.delete.remove(FIRST);
      result.current.delete.remove(SECOND);
    });

    // A load lands while both deletes wait: the server still holds FIRST, so the cache gets it back.
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    expect(cachedNames(queryClient)).toEqual(['First', 'Second', 'Third']);

    firstAnswer.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));

    expect(cachedNames(queryClient)).not.toContain('First');
    expect(boardCount(queryClient)).toBe(2);
    secondAnswer.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it('takes a deleted contact out again when the reload after its success fails', async () => {
    const answer = gate();
    const detail = serveDetail([FIRST, SECOND]);
    server.use(
      http.delete(CONTACT_URL, async () => {
        await answer.opened;
        detail.forget(FIRST.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { queryClient, result } = renderDelete([FIRST, SECOND]);
    await settled(queryClient, result);
    act(() => {
      result.current.delete.remove(FIRST);
    });
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      });
    });
    expect(cachedNames(queryClient)).toEqual(['First', 'Second']);
    server.use(
      http.get(APPLICATION_URL, () => unavailableResponse(DETAIL_PATH)),
    );

    answer.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(cachedNames(queryClient)).toEqual(['Second']);
    expect(boardCount(queryClient)).toBe(1);
  });
});
