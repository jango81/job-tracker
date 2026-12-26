import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  applicationKeys,
  type ApplicationDetail,
  type RecruiterContact,
} from '@/entities/application';
import { ProblemDetailsError } from '@/shared/api';
import {
  buildApplication,
  buildContact,
} from '../../../../test/msw/handlers/application';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import {
  addContactToCache,
  insertContact,
  replaceContactInCache,
} from './cached-contacts';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const CONTACT_ID = '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d';

function newQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function detailWith(contacts: RecruiterContact[]): ApplicationDetail {
  return {
    ...buildApplication({ id: APPLICATION_ID, status: 'applied' }),
    contacts,
  };
}

describe('insertContact', () => {
  it('orders the contacts by creation time, then by id, as the API does', () => {
    const late = buildContact({
      id: '30000000-0000-4000-8000-0000000000aa',
      createdAt: '2026-11-08T10:00:00.000Z',
    });
    const earlyB = buildContact({
      id: '30000000-0000-4000-8000-0000000000bb',
      createdAt: '2026-11-07T10:00:00.000Z',
    });
    const earlyA = buildContact({
      id: '30000000-0000-4000-8000-0000000000ab',
      createdAt: '2026-11-07T10:00:00.000Z',
    });

    expect(insertContact([late, earlyB], earlyA).map((c) => c.id)).toEqual([
      earlyA.id,
      earlyB.id,
      late.id,
    ]);
  });

  it('replaces a contact with the same id instead of adding a second one', () => {
    const original = buildContact({ id: CONTACT_ID, name: 'Before' });
    const renamed = { ...original, name: 'After' };

    expect(insertContact([original], renamed)).toEqual([renamed]);
  });
});

describe('addContactToCache', () => {
  it('writes the saved contact into the cached detail and sets the board count to the new length', () => {
    const queryClient = newQueryClient();
    const existing = buildContact({
      id: '30000000-0000-4000-8000-0000000000e1',
      createdAt: '2026-11-06T10:00:00.000Z',
    });
    const saved = buildContact({
      id: CONTACT_ID,
      createdAt: '2026-11-07T10:00:00.000Z',
    });
    queryClient.setQueryData(
      applicationKeys.detail(APPLICATION_ID),
      detailWith([existing]),
    );
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({
        applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: 1 })],
      }),
    );

    addContactToCache(queryClient, APPLICATION_ID, saved);

    expect(
      queryClient.getQueryData<ApplicationDetail>(
        applicationKeys.detail(APPLICATION_ID),
      )?.contacts,
    ).toEqual([existing, saved]);
    const card = queryClient
      .getQueryData<ReturnType<typeof buildBoard>>(applicationKeys.board())
      ?.columns.flatMap((column) => column.cards)
      .find((item) => item.id === APPLICATION_ID);
    expect(card?.contactCount).toBe(2);
  });

  it('writes nothing when the detail is not cached: the reload corrects the board', () => {
    const queryClient = newQueryClient();
    const board = buildBoard({
      applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: 1 })],
    });
    queryClient.setQueryData(applicationKeys.board(), board);

    addContactToCache(
      queryClient,
      APPLICATION_ID,
      buildContact({ id: CONTACT_ID }),
    );

    expect(
      queryClient.getQueryData(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(board);
  });

  it('leaves a detail that answered not found alone, so a deleted application does not come back', async () => {
    const queryClient = newQueryClient();
    await queryClient
      .fetchQuery({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        queryFn: () =>
          Promise.reject(
            new ProblemDetailsError({
              type: 'https://job-tracker.example/errors/application-not-found',
              title: 'application-not-found',
              status: 404,
              instance: `/api/v1/applications/${APPLICATION_ID}`,
              requestId: 'test-request-id',
            }),
          ),
      })
      .catch(() => undefined);

    addContactToCache(
      queryClient,
      APPLICATION_ID,
      buildContact({ id: CONTACT_ID }),
    );

    expect(
      queryClient.getQueryData(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
  });
});

describe('replaceContactInCache', () => {
  it('replaces the saved contact in place, keeps the API order, and sets the board count', () => {
    const queryClient = newQueryClient();
    const first = buildContact({
      id: '30000000-0000-4000-8000-0000000000f1',
      name: 'First',
      createdAt: '2026-11-06T10:00:00.000Z',
    });
    const second = buildContact({
      id: CONTACT_ID,
      name: 'Before',
      createdAt: '2026-11-07T10:00:00.000Z',
    });
    queryClient.setQueryData(
      applicationKeys.detail(APPLICATION_ID),
      detailWith([first, second]),
    );
    queryClient.setQueryData(
      applicationKeys.board(),
      buildBoard({
        applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: 2 })],
      }),
    );

    replaceContactInCache(queryClient, APPLICATION_ID, {
      ...second,
      name: 'After',
    });

    expect(
      queryClient
        .getQueryData<ApplicationDetail>(applicationKeys.detail(APPLICATION_ID))
        ?.contacts.map((contact) => contact.name),
    ).toEqual(['First', 'After']);
    const card = queryClient
      .getQueryData<ReturnType<typeof buildBoard>>(applicationKeys.board())
      ?.columns.flatMap((column) => column.cards)
      .find((item) => item.id === APPLICATION_ID);
    expect(card?.contactCount).toBe(2);
  });

  it('does not bring back a contact that is no longer in the list', () => {
    const queryClient = newQueryClient();
    const other = buildContact({ id: '30000000-0000-4000-8000-0000000000f2' });
    queryClient.setQueryData(
      applicationKeys.detail(APPLICATION_ID),
      detailWith([other]),
    );

    replaceContactInCache(
      queryClient,
      APPLICATION_ID,
      buildContact({ id: CONTACT_ID }),
    );

    expect(
      queryClient.getQueryData<ApplicationDetail>(
        applicationKeys.detail(APPLICATION_ID),
      )?.contacts,
    ).toEqual([other]);
  });

  it('writes nothing when the detail is not cached', () => {
    const queryClient = newQueryClient();

    replaceContactInCache(
      queryClient,
      APPLICATION_ID,
      buildContact({ id: CONTACT_ID }),
    );

    expect(
      queryClient.getQueryData(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
  });
});
