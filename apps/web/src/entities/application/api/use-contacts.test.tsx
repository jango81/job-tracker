import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '../../../../test/msw/server';
import {
  buildContactList,
  buildContactListItem,
  CONTACT_LIST_URL,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { ContractError, endTokenSession } from '@/shared/api';
import { useContacts } from './use-contacts';

function renderUseContacts() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, ...renderHook(() => useContacts(), { wrapper }) };
}

describe('useContacts', () => {
  it('returns every contact of the user, with the application of each', async () => {
    const list = buildContactList([
      buildContactListItem({
        name: 'Jane Recruiter',
        application: { company: 'Lumo Health', status: 'interview' },
      }),
    ]);
    server.use(contactsReturns(list));

    const { result } = renderUseContacts();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(list);
  });

  it('stores the list under the contacts key, so the writes can invalidate it', async () => {
    server.use(contactsReturns(buildContactList()));

    const { queryClient, result } = renderUseContacts();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(queryClient.getQueryData(['contacts'])).toEqual(buildContactList());
  });

  it('fails with a ContractError when an item does not match the contact schema', async () => {
    const item = buildContactListItem();
    const withoutName = { ...item, name: undefined };
    server.use(
      http.get(CONTACT_LIST_URL, () =>
        HttpResponse.json({ items: [withoutName] }),
      ),
    );

    const { result } = renderUseContacts();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ContractError);
    expect(result.current.data).toBeUndefined();
  });

  it('does not load the list again when it re-renders after the session ended', async () => {
    server.use(contactsReturns(buildContactList()));
    const { queryClient, result, rerender } = renderUseContacts();
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    // What `endSession` does while the page is still mounted.
    endTokenSession();
    queryClient.removeQueries({ queryKey: ['contacts'] });
    rerender();

    expect(result.current.fetchStatus).toBe('idle');
    expect(queryClient.getQueryData(['contacts'])).toBeUndefined();
  });

  it('keeps a list that answers after the session ended out of the cache', async () => {
    let requested: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      requested = resolve;
    });
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      contactsReturns(buildContactList([buildContactListItem()]), async () => {
        requested();
        await held;
      }),
    );
    const { queryClient, result } = renderUseContacts();
    await started;

    // What `endSession` does while the request is still running.
    endTokenSession();
    queryClient.removeQueries({ queryKey: ['contacts'] });
    answer();

    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    expect(result.current.data).toBeUndefined();
    expect(queryClient.getQueryData(['contacts'])).toBeUndefined();
  });
});
