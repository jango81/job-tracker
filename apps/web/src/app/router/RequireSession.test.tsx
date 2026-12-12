import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../test/render';
import {
  buildUser,
  meReturns,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unavailableResponse,
} from '../../../test/msw/handlers/auth';
import { server } from '../../../test/msw/server';
import { guardedRoutes } from '../../../test/guarded-routes';
import { setAccessToken } from '@/shared/api';

const USER = buildUser();

afterEach(() => {
  setAccessToken(null);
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

  it('shows the account load error on a protected page and keeps the page, then Try again loads it', async () => {
    const user = userEvent.setup();
    // The refresh cooldown after a 503 is measured with Date.now, so the test moves the clock.
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshRequests += 1;
        if (refreshRequests === 1) {
          return unavailableResponse(REFRESH_URL);
        }
        return HttpResponse.json({
          accessToken: 'access-token',
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
    );

    const { router } = renderRoutes(guardedRoutes, {
      initialEntries: ['/contacts'],
    });

    await new Promise((r) => setTimeout(r, 400));
    console.log(
      'DBG refreshRequests',
      refreshRequests,
      document.body.innerHTML.slice(0, 120),
    );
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

    now += 6_000;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(refreshRequests).toBe(2);
    expect(router.state.location.pathname).toBe('/contacts');
  });

  it('renders the protected page for a signed-in user', async () => {
    server.use(refreshSucceeds('access-token'), meReturns(USER));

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
