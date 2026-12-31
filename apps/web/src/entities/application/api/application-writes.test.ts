import {
  QueryClient,
  QueryObserver,
  type Mutation,
} from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ProblemDetailsError } from '@/shared/api';
import {
  buildApplication,
  buildContact,
  buildStatusChange,
} from '../../../../test/msw/handlers/application';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { applicationKeys } from './application.keys';
import {
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  patchCachedApplication,
  patchCachedCard,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  reloadContactListAfterWrite,
  removeCachedCard,
} from './application-writes';
import type { Board } from './board.schema';
import {
  buildContactList,
  buildContactListItem,
} from '../../../../test/msw/handlers/contacts';

function newQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** A promise that the test settles, to hold a write open. */
function gate() {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/**
 * Starts a write in the shared scope and returns its mutation. The write runs `onStart` when the
 * request starts, waits for `finish`, and then runs `onSettled`, as a settling write does.
 */
function startWrite(
  queryClient: QueryClient,
  {
    key = applicationWriteKeys.move,
    applicationId,
    finish,
    onStart,
    onSettled,
  }: {
    key?: readonly unknown[];
    applicationId: string;
    finish: Promise<void>;
    onStart?: () => void;
    onSettled?: () => void;
  },
): Mutation<void, unknown, unknown, unknown> {
  const mutation = queryClient.getMutationCache().build(queryClient, {
    mutationKey: key,
    scope: applicationWriteScope,
    mutationFn: () => {
      onStart?.();
      return finish;
    },
    onSettled: () => onSettled?.(),
  });
  void mutation.execute({ applicationId });
  return mutation;
}

function queryOf(queryClient: QueryClient, queryKey: readonly unknown[]) {
  return queryClient.getQueryState(queryKey);
}

describe('applicationWriteKeys', () => {
  it('puts the moves, the next-step saves and the deletes under one prefix', async () => {
    const queryClient = newQueryClient();
    const move = gate();
    const nextStep = gate();
    const deletion = gate();
    startWrite(queryClient, {
      key: applicationWriteKeys.move,
      applicationId: 'app-1',
      finish: move.opened,
    });
    startWrite(queryClient, {
      key: applicationWriteKeys.nextStep,
      applicationId: 'app-2',
      finish: nextStep.opened,
    });
    startWrite(queryClient, {
      key: applicationWriteKeys.delete,
      applicationId: 'app-3',
      finish: deletion.opened,
    });

    // A queued write counts as pending too: only the first one is running.
    await vi.waitFor(() =>
      expect(
        queryClient.isMutating({ mutationKey: applicationWriteKeys.all }),
      ).toBe(3),
    );
    expect(
      queryClient.isMutating({ mutationKey: applicationWriteKeys.move }),
    ).toBe(1);
    move.open();
    nextStep.open();
    deletion.open();
  });
});

describe('applicationWriteScope', () => {
  it('runs the writes one by one, in the order they were made', async () => {
    const queryClient = newQueryClient();
    const started: string[] = [];
    const first = gate();
    const second = gate();
    startWrite(queryClient, {
      applicationId: 'app-1',
      finish: first.opened,
      onStart: () => started.push('first'),
    });
    const secondWrite = startWrite(queryClient, {
      applicationId: 'app-2',
      finish: second.opened,
      onStart: () => started.push('second'),
    });

    await vi.waitFor(() => expect(started).toEqual(['first']));
    expect(secondWrite.state.isPaused).toBe(true);
    first.open();
    await vi.waitFor(() => expect(secondWrite.state.status).toBe('pending'));
    await vi.waitFor(() => expect(started).toEqual(['first', 'second']));
    second.open();
    await vi.waitFor(() => expect(secondWrite.state.status).toBe('success'));
  });
});

describe('patchCachedApplication', () => {
  it('sets the given fields of the cached application and keeps the others', () => {
    const queryClient = newQueryClient();
    const application = buildApplication({
      id: 'app-1',
      company: 'Lumo Health',
      status: 'applied',
      notes: 'Call back on Monday.',
    });
    queryClient.setQueryData(applicationKeys.detail('app-1'), application);

    patchCachedApplication(queryClient, 'app-1', { status: 'screening' });

    expect(queryClient.getQueryData(applicationKeys.detail('app-1'))).toEqual({
      ...application,
      status: 'screening',
    });
  });

  it('keeps the cached contacts, which the patch does not carry', () => {
    const queryClient = newQueryClient();
    const contacts = [buildContact({ name: 'Jane Recruiter' })];
    queryClient.setQueryData(applicationKeys.detail('app-1'), {
      ...buildApplication({ id: 'app-1', status: 'applied' }),
      contacts,
    });

    patchCachedApplication(queryClient, 'app-1', { status: 'screening' });

    expect(
      queryClient.getQueryData(applicationKeys.detail('app-1')),
    ).toMatchObject({ status: 'screening', contacts });
  });

  it('does not create the application when it is not cached', () => {
    const queryClient = newQueryClient();

    patchCachedApplication(queryClient, 'app-1', { status: 'screening' });

    expect(
      queryClient.getQueryData(applicationKeys.detail('app-1')),
    ).toBeUndefined();
  });

  it('leaves a query that answered not found as it is', () => {
    const queryClient = newQueryClient();
    queryClient
      .getQueryCache()
      .build(queryClient, { queryKey: applicationKeys.detail('app-1') })
      .setState({
        status: 'error',
        error: new ProblemDetailsError({
          type: 'https://job-tracker.example/errors/application-not-found',
          title: 'Application not found',
          status: 404,
          instance: '/api/v1/applications/app-1',
          requestId: 'test-request-id',
        }),
        fetchStatus: 'idle',
      });

    patchCachedApplication(queryClient, 'app-1', { status: 'screening' });

    const state = queryOf(queryClient, applicationKeys.detail('app-1'));
    expect(state?.status).toBe('error');
    expect(state?.data).toBeUndefined();
  });

  it('still sets the fields of a cached application whose last reload failed for another reason', () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(
      applicationKeys.detail('app-1'),
      buildApplication({ id: 'app-1', status: 'applied' }),
    );
    queryClient
      .getQueryCache()
      .find({ queryKey: applicationKeys.detail('app-1') })
      ?.setState({
        error: new Error('network down'),
        status: 'error',
        fetchStatus: 'idle',
      });

    patchCachedApplication(queryClient, 'app-1', { status: 'screening' });

    expect(
      queryClient.getQueryData<{ status: string }>(
        applicationKeys.detail('app-1'),
      )?.status,
    ).toBe('screening');
  });
});

describe('patchCachedCard', () => {
  it('changes the given fields of one card and keeps its stage and place', () => {
    const queryClient = newQueryClient();
    const acme = buildBoardCard({
      id: 'card-1',
      company: 'Acme Corp',
      logoKey: '0123456789abcdef'.repeat(4),
    });
    const lumo = buildBoardCard({ id: 'card-2', company: 'Lumo Health' });
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({ applied: [acme, lumo] }),
    );

    patchCachedCard(queryClient, 'card-1', {
      nextStepLabel: 'Technical interview',
      contactCount: 2,
    });

    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
      buildBoard({
        applied: [
          { ...acme, nextStepLabel: 'Technical interview', contactCount: 2 },
          lumo,
        ],
      }),
    );
  });

  it('leaves the board as it is when the card is not on it', () => {
    const queryClient = newQueryClient();
    const board = buildBoard({ applied: [buildBoardCard({ id: 'card-1' })] });
    queryClient.setQueryData(applicationKeys.board(), board);

    patchCachedCard(queryClient, 'card-404', { company: 'Ghost Ltd' });

    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(board);
  });

  it('does not create the board when it is not cached', () => {
    const queryClient = newQueryClient();

    patchCachedCard(queryClient, 'card-1', { company: 'Acme Corp' });

    expect(queryClient.getQueryData(applicationKeys.board())).toBeUndefined();
  });
});

describe('removeCachedCard', () => {
  it('removes the card and keeps the order of the other cards in its stage', () => {
    const queryClient = newQueryClient();
    const first = buildBoardCard({ id: 'card-1' });
    const middle = buildBoardCard({ id: 'card-2' });
    const last = buildBoardCard({ id: 'card-3' });
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({ applied: [first, middle, last] }),
    );

    removeCachedCard(queryClient, 'card-2');

    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
      buildBoard({ applied: [first, last] }),
    );
  });

  it('keeps every stage, so an emptied stage stays on the board', () => {
    const queryClient = newQueryClient();
    const board = buildBoard({ offer: [buildBoardCard({ id: 'card-1' })] });
    queryClient.setQueryData(applicationKeys.board(), board);

    removeCachedCard(queryClient, 'card-1');

    const after = queryClient.getQueryData<Board>(applicationKeys.board());
    expect(after?.columns.map((column) => column.status)).toEqual(
      board.columns.map((column) => column.status),
    );
    expect(after?.columns.every((column) => column.cards.length === 0)).toBe(
      true,
    );
  });

  it('leaves the board as it is when the card is not on it', () => {
    const queryClient = newQueryClient();
    const board = buildBoard({ applied: [buildBoardCard({ id: 'card-1' })] });
    queryClient.setQueryData(applicationKeys.board(), board);

    removeCachedCard(queryClient, 'card-404');

    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(board);
  });

  it('does not create the board when it is not cached', () => {
    const queryClient = newQueryClient();

    removeCachedCard(queryClient, 'card-1');

    expect(queryClient.getQueryData(applicationKeys.board())).toBeUndefined();
  });
});

describe('cancelCachedReads', () => {
  it('cancels the running board load and the running load of the application, but not its history', async () => {
    const queryClient = newQueryClient();
    const cancelled: string[] = [];
    const hold = gate();
    const load = (queryKey: readonly unknown[], name: string) =>
      queryClient.fetchQuery({
        queryKey,
        queryFn: ({ signal }) =>
          new Promise<string>((resolve, reject) => {
            signal.addEventListener('abort', () => {
              cancelled.push(name);
              reject(signal.reason);
            });
            void hold.opened.then(() => resolve(name));
          }),
      });
    const loads = [
      load(applicationKeys.board(), 'board'),
      load(applicationKeys.detail('app-1'), 'detail'),
      load(applicationKeys.history('app-1'), 'history'),
    ];

    cancelCachedReads(queryClient, 'app-1');
    hold.open();
    const [board, detail, history] = await Promise.allSettled(loads);

    expect(cancelled.sort()).toEqual(['board', 'detail']);
    expect(board?.status).toBe('rejected');
    expect(detail?.status).toBe('rejected');
    expect(history).toEqual({ status: 'fulfilled', value: 'history' });
  });
});

describe('reloadBoardAfterLastWrite', () => {
  it('reloads the board when the settling write is the last one', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(applicationKeys.board(), buildBoard());
    const hold = gate();

    const write = startWrite(queryClient, {
      applicationId: 'app-1',
      finish: hold.opened,
      onSettled: () => reloadBoardAfterLastWrite(queryClient),
    });
    hold.open();
    await vi.waitFor(() => expect(write.state.status).toBe('success'));

    expect(queryOf(queryClient, applicationKeys.board())?.isInvalidated).toBe(
      true,
    );
  });

  it('waits while a write of another kind is still pending, and reloads after the last one', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(applicationKeys.board(), buildBoard());
    const first = gate();
    const second = gate();
    const onSettled = () => reloadBoardAfterLastWrite(queryClient);

    const firstWrite = startWrite(queryClient, {
      key: applicationWriteKeys.move,
      applicationId: 'app-1',
      finish: first.opened,
      onSettled,
    });
    const secondWrite = startWrite(queryClient, {
      key: applicationWriteKeys.delete,
      applicationId: 'app-2',
      finish: second.opened,
      onSettled,
    });
    first.open();
    await vi.waitFor(() => expect(firstWrite.state.status).toBe('success'));
    expect(queryOf(queryClient, applicationKeys.board())?.isInvalidated).toBe(
      false,
    );

    second.open();
    await vi.waitFor(() => expect(secondWrite.state.status).toBe('success'));
    expect(queryOf(queryClient, applicationKeys.board())?.isInvalidated).toBe(
      true,
    );
  });
});

describe('reloadApplicationAfterLastWrite', () => {
  it('reloads the application and its history after the last write of it', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(
      applicationKeys.detail('app-1'),
      buildApplication({ id: 'app-1' }),
    );
    queryClient.setQueryData(applicationKeys.history('app-1'), {
      items: [buildStatusChange()],
    });
    const hold = gate();

    const write = startWrite(queryClient, {
      applicationId: 'app-1',
      finish: hold.opened,
      onSettled: () => reloadApplicationAfterLastWrite(queryClient, 'app-1'),
    });
    hold.open();
    await vi.waitFor(() => expect(write.state.status).toBe('success'));

    expect(
      queryOf(queryClient, applicationKeys.detail('app-1'))?.isInvalidated,
    ).toBe(true);
    expect(
      queryOf(queryClient, applicationKeys.history('app-1'))?.isInvalidated,
    ).toBe(true);
  });

  it('waits while another write of the same application is pending', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(
      applicationKeys.detail('app-1'),
      buildApplication({ id: 'app-1' }),
    );
    const first = gate();
    const second = gate();
    const onSettled = () =>
      reloadApplicationAfterLastWrite(queryClient, 'app-1');

    const firstWrite = startWrite(queryClient, {
      key: applicationWriteKeys.move,
      applicationId: 'app-1',
      finish: first.opened,
      onSettled,
    });
    const secondWrite = startWrite(queryClient, {
      key: applicationWriteKeys.nextStep,
      applicationId: 'app-1',
      finish: second.opened,
      onSettled,
    });
    first.open();
    await vi.waitFor(() => expect(firstWrite.state.status).toBe('success'));
    expect(
      queryOf(queryClient, applicationKeys.detail('app-1'))?.isInvalidated,
    ).toBe(false);

    second.open();
    await vi.waitFor(() => expect(secondWrite.state.status).toBe('success'));
    expect(
      queryOf(queryClient, applicationKeys.detail('app-1'))?.isInvalidated,
    ).toBe(true);
  });

  it('is not held back by a write of another application that is still pending', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(
      applicationKeys.detail('app-1'),
      buildApplication({ id: 'app-1' }),
    );
    const own = gate();
    const other = gate();
    const onSettled = () =>
      reloadApplicationAfterLastWrite(queryClient, 'app-1');

    // The write of the other application is queued behind this one, so it is still pending when
    // this one settles.
    const ownWrite = startWrite(queryClient, {
      applicationId: 'app-1',
      finish: own.opened,
      onSettled,
    });
    const otherWrite = startWrite(queryClient, {
      applicationId: 'app-2',
      finish: other.opened,
    });
    own.open();
    await vi.waitFor(() => expect(ownWrite.state.status).toBe('success'));

    expect(
      queryOf(queryClient, applicationKeys.detail('app-1'))?.isInvalidated,
    ).toBe(true);
    other.open();
    await vi.waitFor(() => expect(otherWrite.state.status).toBe('success'));
  });
});

describe('reloadContactListAfterWrite', () => {
  it('marks the contact list stale when the write settles', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    const hold = gate();

    const write = startWrite(queryClient, {
      applicationId: 'app-1',
      finish: hold.opened,
      onSettled: () => reloadContactListAfterWrite(queryClient),
    });
    hold.open();
    await vi.waitFor(() => expect(write.state.status).toBe('success'));

    expect(
      queryOf(queryClient, applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('marks the contact list stale while another write waits, where the board reload waits', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    queryClient.setQueryData(applicationKeys.board(), buildBoard());
    const first = gate();
    const second = gate();
    const onSettled = () => {
      reloadBoardAfterLastWrite(queryClient);
      reloadContactListAfterWrite(queryClient);
    };

    const firstWrite = startWrite(queryClient, {
      key: applicationWriteKeys.move,
      applicationId: 'app-1',
      finish: first.opened,
      onSettled,
    });
    const secondWrite = startWrite(queryClient, {
      key: applicationWriteKeys.notes,
      applicationId: 'app-1',
      finish: second.opened,
      onSettled,
    });
    first.open();
    await vi.waitFor(() => expect(firstWrite.state.status).toBe('success'));

    expect(
      queryOf(queryClient, applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
    expect(queryOf(queryClient, applicationKeys.board())?.isInvalidated).toBe(
      false,
    );

    second.open();
    await vi.waitFor(() => expect(secondWrite.state.status).toBe('success'));
  });
});

describe('reloadContactListAfterWrite with a load that is running', () => {
  it('does not keep a list that the running load read before the write, so the next read loads it again', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    const beforeWrite = buildContactList([
      buildContactListItem({ name: 'Read Before Write' }),
    ]);
    const afterWrite = buildContactList([
      buildContactListItem({ name: 'Saved After Write' }),
    ]);
    const answer = gate();
    // A load that started before the write and answers with the list as it was then.
    const running = queryClient.prefetchQuery({
      queryKey: applicationKeys.contacts(),
      queryFn: async () => {
        await answer.opened;
        return beforeWrite;
      },
    });

    reloadContactListAfterWrite(queryClient);
    answer.open();
    await running;

    const next = await queryClient.fetchQuery({
      queryKey: applicationKeys.contacts(),
      queryFn: () => afterWrite,
      staleTime: 30_000,
    });
    expect(next).toEqual(afterWrite);
  });

  it('loads the list again after the write while a page watches it, and shows the list read after the write', async () => {
    const queryClient = newQueryClient();
    const beforeWrite = buildContactList([
      buildContactListItem({ name: 'Read Before Write' }),
    ]);
    const afterWrite = buildContactList([
      buildContactListItem({ name: 'Saved After Write' }),
    ]);
    const answer = gate();
    let reads = 0;
    const observer = new QueryObserver(queryClient, {
      queryKey: applicationKeys.contacts(),
      queryFn: async () => {
        reads += 1;
        if (reads === 1) {
          await answer.opened;
          return beforeWrite;
        }
        return afterWrite;
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(reads).toBe(1));

    reloadContactListAfterWrite(queryClient);
    answer.open();

    await vi.waitFor(() =>
      expect(observer.getCurrentResult().data).toEqual(afterWrite),
    );
    unsubscribe();
    expect(reads).toBe(2);
  });
});
