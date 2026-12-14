import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  buildUser,
  meReturns,
  problemResponse,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { guardedRoutes } from '../../../../test/guarded-routes';
import { setAccessToken } from '@/shared/api';
import { buildAccessToken } from '../../../../test/access-token';

const ACCESS_TOKEN = buildAccessToken('access-token');

const USER = buildUser();

afterEach(() => {
  setAccessToken(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RequireSession', () => {
  it('sends an anonymous user from a protected page to /login, keeping the page in the state', async () => {
    server.use(refreshFails());

    const { router } = renderRoutes(guardedRoutes, {
      initialEntries: ['/contacts?x=1#h'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({
      from: expect.objectContaining({
        pathname: '/contacts',
        search: '?x=1',
        hash: '#h',
      }),
    });
    expect(screen.queryByText('Not signed in')).not.toBeInTheDocument();
  });

  it('leaves the search text out of the return path, so the next user does not get it, and keeps the other parameters', async () => {
    server.use(refreshFails());

    const { router } = renderRoutes(guardedRoutes, {
      initialEntries: ['/?q=Lumo%20Health&filter=soon'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(router.state.location.state).toEqual({
      from: { pathname: '/', search: '?filter=soon', hash: '' },
    });
  });

  it('shows the account load error on a protected page and keeps the page, then Try again loads it at once', async () => {
    const user = userEvent.setup();
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshRequests += 1;
        if (refreshRequests === 1) {
          return unavailableResponse(REFRESH_URL);
        }
        return HttpResponse.json({
          accessToken: ACCESS_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
    );

    const { router } = renderRoutes(guardedRoutes, {
      initialEntries: ['/contacts'],
    });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load your account',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Check your connection and try again.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/contacts');

    // The explicit retry skips the short cooldown that the 503 started.
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(2);
    expect(router.state.location.pathname).toBe('/contacts');
  });

  it('disables Try again with the wait after a rate limit, and enables it when the wait ends', async () => {
    // The wait is measured with the clock, and its end is a timer: both are faked. The clock keeps
    // moving with real time, so the screen queries still resolve without a real sleep.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshRequests += 1;
        if (refreshRequests === 1) {
          return problemResponse(429, 'rate-limited', REFRESH_URL, {
            retryAfterSeconds: 30,
          });
        }
        return HttpResponse.json({
          accessToken: ACCESS_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
    );
    renderRoutes(guardedRoutes, { initialEntries: ['/contacts'] });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load your account',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Too many attempts. Try again in 30 seconds.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(2);
  });

  it('renders the protected page for a signed-in user', async () => {
    server.use(refreshSucceeds(ACCESS_TOKEN), meReturns(USER));

    const { router } = renderRoutes(guardedRoutes, {
      initialEntries: ['/contacts'],
    });

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/contacts');
    });
  });
});

describe('RequireSession rate limits', () => {
  it('disables Try again for the Retry-After wait of a plain-text 429, and enables it when the wait ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshRequests += 1;
        if (refreshRequests === 1) {
          return new HttpResponse('slow down', {
            status: 429,
            headers: { 'Retry-After': '30' },
          });
        }
        return HttpResponse.json({
          accessToken: ACCESS_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
    );

    renderRoutes(guardedRoutes, { initialEntries: ['/contacts'] });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'We could not load your account',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Too many attempts. Try again in 30 seconds.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();

    // The retry that the wait allows succeeds, so no cooldown is left for the next test.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(2);
  });

  it('shows the wait of a second rate limit, not the first one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshRequests += 1;
        if (refreshRequests === 3) {
          return HttpResponse.json({
            accessToken: ACCESS_TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        }
        return problemResponse(429, 'rate-limited', REFRESH_URL, {
          retryAfterSeconds: refreshRequests === 1 ? 30 : 45,
        });
      }),
      meReturns(USER),
    );
    renderRoutes(guardedRoutes, { initialEntries: ['/contacts'] });

    expect(
      await screen.findByText('Too many attempts. Try again in 30 seconds.'),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText('Too many attempts. Try again in 45 seconds.'),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(2);

    // The second wait ends, and the third request succeeds, so no cooldown is left behind.
    act(() => {
      vi.advanceTimersByTime(45_000);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(3);
  });
});
