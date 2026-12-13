import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InitialEntry } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  buildUser,
  loginSucceeds,
  logoutSucceeds,
  meReturns,
  refreshFails,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { guardedRoutes } from '../../../../test/guarded-routes';
import { getAccessToken, setAccessToken } from '@/shared/api';
import { buildAccessToken } from '../../../../test/access-token';

const ACCESS_TOKEN = buildAccessToken('access-token');

const EMAIL = 'jane.doe@example.com';
const PASSWORD = 'password1';
const TOKEN = buildAccessToken('access-token-from-login');

function renderGuardedApp(initialEntries: InitialEntry[] = ['/login']) {
  return renderRoutes(guardedRoutes, { initialEntries });
}

/** Types the email and password, then presses the Sign in button. */
async function submitForm(user: ReturnType<typeof userEvent.setup>) {
  // The root layout shows the loader first, so the form appears after the session has loaded.
  await screen.findByLabelText('Email');
  await user.type(screen.getByLabelText('Email'), EMAIL);
  await user.type(screen.getByLabelText('Password'), PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  // The root layout restores the session first; these tests start signed out.
  server.use(refreshFails());
});

afterEach(() => {
  setAccessToken(null);
});

describe('RedirectIfSignedIn', () => {
  describe('after sign-in', () => {
    beforeEach(() => {
      server.use(loginSucceeds(TOKEN), meReturns(buildUser({ email: EMAIL })));
    });

    it('goes to the board, replaces the sign-in entry and shows the account', async () => {
      const user = userEvent.setup();
      const { router } = renderGuardedApp();

      await submitForm(user);

      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
      expect(router.state.historyAction).toBe('REPLACE');
      expect(getAccessToken()).toBe(TOKEN);
    });

    it('returns to the page the user came from, with its search and hash', async () => {
      const user = userEvent.setup();
      const { router } = renderGuardedApp([
        {
          pathname: '/login',
          state: {
            from: {
              pathname: '/applications/42',
              search: '?tab=notes',
              hash: '#history',
            },
          },
        },
      ]);

      await submitForm(user);

      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/applications/42');
      expect(router.state.location.search).toBe('?tab=notes');
      expect(router.state.location.hash).toBe('#history');
    });

    it('goes to the board when the return path is another origin', async () => {
      const user = userEvent.setup();
      const { router } = renderGuardedApp([
        { pathname: '/login', state: { from: { pathname: '//evil.example' } } },
      ]);

      await submitForm(user);

      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });

    it('goes to the board when the return path is the sign-in page', async () => {
      const user = userEvent.setup();
      const { router } = renderGuardedApp([
        { pathname: '/login', state: { from: { pathname: '/login' } } },
      ]);

      await submitForm(user);

      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });
  });

  describe('a signed-in user who opens /login', () => {
    it('is sent on to the page in the state, replacing the entry, without any sign-in request', async () => {
      let authRequests = 0;
      const countAuthRequest = () => {
        authRequests += 1;
      };
      server.use(
        refreshSucceeds(ACCESS_TOKEN, countAuthRequest),
        meReturns(buildUser({ email: EMAIL })),
        loginSucceeds(TOKEN, countAuthRequest),
        logoutSucceeds(countAuthRequest),
      );
      const { router } = renderGuardedApp(['/']);
      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      // Only the requests after the session was loaded count.
      authRequests = 0;

      await act(async () => {
        await router.navigate('/login', {
          state: { from: { pathname: '/contacts' } },
        });
      });

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/contacts');
      });
      expect(router.state.historyAction).toBe('REPLACE');
      expect(authRequests).toBe(0);
    });

    it('goes to the board when the sign-in page is opened without a return path', async () => {
      server.use(
        refreshSucceeds(ACCESS_TOKEN),
        meReturns(buildUser({ email: EMAIL })),
      );
      const { router } = renderGuardedApp(['/']);
      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();

      await act(async () => {
        await router.navigate('/login');
      });

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/');
      });
    });
  });
});
