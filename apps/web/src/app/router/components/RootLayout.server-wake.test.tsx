import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { preloadPages } from '../../../../test/preload-pages';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import {
  buildUser,
  loginSucceeds,
  meReturns,
  refreshFails,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import { buildAccessToken } from '../../../../test/access-token';
import { setAccessToken } from '@/shared/api';
import { routes } from '../routes';

const LIVE_URL = '/api/v1/health/live';
const NOTICE_TEXT =
  'The server may be waking up after a quiet period. This can take up to a minute.';
const NEW_TOKEN = buildAccessToken('new-token');
const TOKEN = buildAccessToken('access-token-from-login');
const CREDENTIALS = { email: 'jane.doe@example.com', password: 'password1' };
/** The wait turns slow after 3 s and polls again after 3 s (see `shared/server-wake`). */
const SLOW_WAIT_MS = 3_000;
const POLL_RETRY_MS = 3_000;

/** The requests that reached the server, in order. */
let order: string[] = [];

/**
 * Answers the liveness probe with each answer in turn; the last one repeats. HTML stands for a host
 * that is still waking up.
 */
function serveHealth(...answers: Array<'html' | 'ok'>): void {
  let index = 0;
  server.use(
    http.get(LIVE_URL, () => {
      order.push('health');
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      return answer === 'ok'
        ? HttpResponse.json({ status: 'ok' })
        : HttpResponse.html('<!doctype html><html></html>');
    }),
  );
}

function serveSession(): void {
  server.use(
    refreshSucceeds(NEW_TOKEN, () => {
      order.push('refresh');
    }),
    meReturns(buildUser(), () => {
      order.push('me');
    }),
  );
}

function serveSignIn(): void {
  server.use(
    loginSucceeds(TOKEN, () => {
      order.push('login');
    }),
    meReturns(buildUser(), () => {
      order.push('me');
    }),
  );
}

async function signIn(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Email'), CREDENTIALS.email);
  await user.type(screen.getByLabelText('Password'), CREDENTIALS.password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeAll(async () => {
  // The first lazy page of a run pays its cold transform; this keeps it out of the findBy timeout.
  await preloadPages();
});

beforeEach(() => {
  order = [];
});

afterEach(() => {
  vi.useRealTimers();
  setAccessToken(null);
  vi.unstubAllEnvs();
});

describe('RootLayout with the build flag off', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_COLD_START', 'false');
  });

  it('shows no notice during the initial load, and sends no liveness probe', async () => {
    serveSession();
    serveHealth('html');

    renderRoutes(routes, { initialEntries: ['/'] });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(NOTICE_TEXT)).not.toBeInTheDocument();
    expect(order).toEqual(['refresh', 'me']);
  });

  it('shows no notice during a sign-in on /login, and sends no liveness probe', async () => {
    server.use(refreshFails());
    serveSignIn();
    serveHealth('html');
    renderRoutes(routes, { initialEntries: ['/login'] });
    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });

    await signIn(userEvent.setup());

    await waitFor(() => {
      expect(order).toContain('me');
    });
    expect(order).toEqual(['login', 'me']);
    expect(screen.queryByText(NOTICE_TEXT)).not.toBeInTheDocument();
  });
});

describe('RootLayout with the build flag on', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_COLD_START', 'true');
    // The wait is timed by the fake clock. The clock keeps moving with real time, so the screen
    // queries still resolve; the steps below are advanced explicitly.
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it('shows the notice next to the loader during the initial load, then removes it', async () => {
    serveSession();
    // The probes answer at 0 s (HTML), 3 s (HTML) and 6 s (live).
    serveHealth('html', 'html', 'ok');

    renderRoutes(routes, { initialEntries: ['/'] });
    expect(
      await screen.findByRole('status', { name: 'Loading…' }),
    ).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(SLOW_WAIT_MS);
    expect(screen.getByText(NOTICE_TEXT)).toBeInTheDocument();
    expect(
      screen.getByRole('status', { name: 'Loading…' }),
    ).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(POLL_RETRY_MS);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(NOTICE_TEXT)).not.toBeInTheDocument();
    expect(order).toEqual(['health', 'health', 'health', 'refresh', 'me']);
  });

  it('shows the notice on /login during a sign-in, and sends the credentials only after the wait', async () => {
    server.use(refreshFails());
    serveSignIn();
    // The first probe belongs to the initial load and is live; the sign-in probes are slow, then live.
    serveHealth('ok', 'html', 'html', 'ok');
    renderRoutes(routes, { initialEntries: ['/login'] });
    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await signIn(user);

    // The probes answer at 0 s (HTML), 3 s (HTML) and 6 s (live) after the sign-in is pressed.
    await vi.advanceTimersByTimeAsync(SLOW_WAIT_MS);
    expect(screen.getByText(NOTICE_TEXT)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeEnabled();
    expect(order).not.toContain('login');

    await vi.advanceTimersByTimeAsync(POLL_RETRY_MS);
    await waitFor(() => {
      expect(order).toContain('me');
    });
    expect(order).toEqual([
      'health',
      'health',
      'health',
      'health',
      'login',
      'me',
    ]);
    expect(screen.queryByText(NOTICE_TEXT)).not.toBeInTheDocument();
  });
});
