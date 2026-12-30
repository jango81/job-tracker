import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import {
  applicationKeys,
  type Application,
  type Board,
  type UpdateApplicationBody,
} from '@/entities/application';
import {
  buildApplication,
  createSucceeds,
  updateSucceeds,
} from '../../../../test/msw/handlers/application';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { useSaveApplication } from './use-save-application';

/** The cached detail as section 18 will hold it: the application with its contacts. */
type CachedDetail = Application & { contacts: { id: string }[] };

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';

const BODY: UpdateApplicationBody = {
  company: 'Lumo Health',
  role: 'Backend Developer',
  vacancyUrl: null,
  nextStepAt: null,
  nextStepLabel: null,
  notes: null,
};

function renderSave() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(() => useSaveApplication(), {
    wrapper: Wrapper,
  });
  return { queryClient, save: result };
}

describe('useSaveApplication cache after an edit', () => {
  it('writes the saved answer over the cached detail, so a reopened form shows the saved values', async () => {
    const { queryClient, save } = renderSave();
    const cached = buildApplication({
      id: APPLICATION_ID,
      role: 'Software Engineer',
    });
    queryClient.setQueryData<Application>(
      applicationKeys.detail(APPLICATION_ID),
      cached,
    );
    server.use(
      updateSucceeds(
        buildApplication({ id: APPLICATION_ID, role: 'Backend Developer' }),
      ),
    );

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'edit',
        id: APPLICATION_ID,
        body: BODY,
      });
    });

    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.role,
    ).toBe('Backend Developer');
  });

  it('marks the contact list stale after an edit saves, since it shows the company and the role', async () => {
    const { queryClient, save } = renderSave();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    server.use(updateSucceeds(buildApplication({ id: APPLICATION_ID })));

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'edit',
        id: APPLICATION_ID,
        body: BODY,
      });
    });

    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('writes a removed logo into the cached detail and sends the board to a refetch, which shows it on the cards and in the search', async () => {
    const { queryClient, save } = renderSave();
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    queryClient.setQueryData<Application>(
      applicationKeys.detail(APPLICATION_ID),
      buildApplication({ id: APPLICATION_ID, logoUrl }),
    );
    queryClient.setQueryData<Board>(
      applicationKeys.board(),
      buildBoard({
        applied: [buildBoardCard({ id: APPLICATION_ID, logoUrl })],
      }),
    );
    server.use(
      updateSucceeds(buildApplication({ id: APPLICATION_ID, logoUrl: null })),
    );

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'edit',
        id: APPLICATION_ID,
        body: { ...BODY, logoUrl: null },
      });
    });

    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.logoUrl,
    ).toBeNull();
    // The board, which the cards and the mobile search read, is refetched after the save.
    expect(
      queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
    ).toBe(true);
  });

  it('leaves the contact list as it is after a new application is created', async () => {
    const { queryClient, save } = renderSave();
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    server.use(createSucceeds(buildApplication({ id: APPLICATION_ID })));

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'create',
        body: {
          company: 'Lumo Health',
          role: 'Backend Developer',
          status: 'wishlist',
          vacancyUrl: null,
          nextStepAt: null,
          nextStepLabel: null,
          notes: null,
        },
      });
    });

    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(false);
  });

  it('keeps the cached fields the answer does not have, such as the contacts', async () => {
    const { queryClient, save } = renderSave();
    const contacts = [{ id: '9b1d4e2a-7c3f-4a5b-8d6e-1f2a3b4c5d6e' }];
    queryClient.setQueryData<CachedDetail>(
      applicationKeys.detail(APPLICATION_ID),
      {
        ...buildApplication({ id: APPLICATION_ID, role: 'Software Engineer' }),
        contacts,
      },
    );
    server.use(
      updateSucceeds(
        buildApplication({ id: APPLICATION_ID, role: 'Backend Developer' }),
      ),
    );

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'edit',
        id: APPLICATION_ID,
        body: BODY,
      });
    });

    const cached = queryClient.getQueryData<CachedDetail>(
      applicationKeys.detail(APPLICATION_ID),
    );
    expect(cached?.role).toBe('Backend Developer');
    expect(cached?.contacts).toEqual(contacts);
  });

  it('writes nothing into the detail cache when the detail is not cached', async () => {
    const { queryClient, save } = renderSave();
    server.use(
      updateSucceeds(
        buildApplication({ id: APPLICATION_ID, role: 'Backend Developer' }),
      ),
    );

    await act(async () => {
      await save.current.mutateAsync({
        mode: 'edit',
        id: APPLICATION_ID,
        body: BODY,
      });
    });

    expect(
      queryClient.getQueryData(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
    expect(
      queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
  });
});
