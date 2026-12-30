import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import {
  APPLICATION_URL,
  applicationReturns,
  buildApplication,
} from '../../../../test/msw/handlers/application';
import { server } from '../../../../test/msw/server';
import { ContractError } from '@/shared/api';
import { useApplication } from './use-application';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';

function renderUseApplication() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return renderHook(() => useApplication(APPLICATION_ID), { wrapper });
}

describe('useApplication', () => {
  it('returns the application parsed from the detail response', async () => {
    const application = buildApplication({
      id: APPLICATION_ID,
      company: 'Lumo Health',
      status: 'screening',
      nextStepAt: '2026-11-20T13:30:00.000Z',
    });
    server.use(applicationReturns(application));

    const { result } = renderUseApplication();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({ ...application, contacts: [] });
  });

  it('keeps the logo address, and reads an unsafe one as none', async () => {
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    server.use(applicationReturns(buildApplication({ logoUrl })));

    const { result } = renderUseApplication();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.logoUrl).toBe(logoUrl);

    server.use(
      applicationReturns(buildApplication({ logoUrl: 'javascript:alert(1)' })),
    );
    const { result: unsafe } = renderUseApplication();

    await waitFor(() => {
      expect(unsafe.current.isSuccess).toBe(true);
    });
    expect(unsafe.current.data?.logoUrl).toBeNull();
  });

  it('fails with a ContractError when the status is one the client does not know', async () => {
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.json({
          ...buildApplication({ id: APPLICATION_ID }),
          status: 'archived',
        }),
      ),
    );

    const { result } = renderUseApplication();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ContractError);
    expect(result.current.data).toBeUndefined();
  });
});
