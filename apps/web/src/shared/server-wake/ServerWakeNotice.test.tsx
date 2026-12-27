import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/msw/server';
import { SLOW_WAIT_AFTER_MS } from './config';
import { ServerWakeNotice } from './ServerWakeNotice';
import { waitForServer } from './wait-for-server';

const LIVE_URL = '/api/v1/health/live';
const NOTICE_TEXT =
  'The server may be waking up after a quiet period. This can take up to a minute.';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubEnv('VITE_API_COLD_START', 'true');
  server.use(
    http.get(LIVE_URL, () =>
      HttpResponse.text('upstream error', { status: 503 }),
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('ServerWakeNotice with the build flag off', () => {
  it('renders nothing at all', () => {
    vi.stubEnv('VITE_API_COLD_START', 'false');

    const { container } = render(<ServerWakeNotice />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('ServerWakeNotice with the build flag on', () => {
  it('renders an empty status region before any wait is slow', () => {
    render(<ServerWakeNotice />);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the notice once a wait has run for 3 s, and removes it when the wait ends', async () => {
    render(<ServerWakeNotice />);
    const controller = new AbortController();
    const wait = waitForServer(controller.signal).catch(() => undefined);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SLOW_WAIT_AFTER_MS - 1);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE_TEXT);

    await act(async () => {
      controller.abort();
      await wait;
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
