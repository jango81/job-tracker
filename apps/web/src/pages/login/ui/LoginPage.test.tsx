import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { InitialEntry } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  authFails,
  buildUser,
  LOGIN_URL,
  loginSucceeds,
  logoutSucceeds,
  ME_URL,
  meReturns,
  refreshFails,
  REGISTER_URL,
  unauthenticatedResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { useMe } from '@/entities/session';
import { getAccessToken, setAccessToken } from '@/shared/api';
import { LoginPage } from './LoginPage';

const EMAIL = 'jane.doe@example.com';
const PASSWORD = 'password1';
const TOKEN = 'access-token-from-login';
const SIGN_IN_ERROR = 'Email or password is incorrect.';

/** The board stand-in: it shows the signed-in account, so a test can see who is in. */
function BoardStub() {
  const session = useMe();
  return (
    <p>
      {session.status === 'authenticated'
        ? `Signed in as ${session.user.email}`
        : 'Not signed in'}
    </p>
  );
}

function renderLoginPage(initialEntries: InitialEntry[] = ['/login']) {
  return renderRoutes(
    [
      { path: '/login', Component: LoginPage },
      { path: '/', Component: BoardStub },
      { path: '/applications/:id', Component: BoardStub },
    ],
    { initialEntries },
  );
}

/** Types the email and password, then presses the button named `button`. */
async function submitForm(
  user: ReturnType<typeof userEvent.setup>,
  { email = EMAIL, password = PASSWORD, button = 'Sign in' } = {},
) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: button }));
}

afterEach(() => {
  setAccessToken(null);
});

describe('LoginPage', () => {
  describe('sign-in tab', () => {
    it('opens on Sign in with the email and password fields', () => {
      renderLoginPage();

      expect(screen.getByRole('tab', { name: 'Sign in' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
      expect(screen.getByLabelText('Password')).toHaveAttribute(
        'autocomplete',
        'current-password',
      );
    });

    it('has no name field, no password hint and no links for features the app does not have', () => {
      renderLoginPage();

      expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
      expect(
        screen.queryByText('At least 8 characters.'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: /forgot password/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /continue with email link/i }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/terms and privacy/i)).not.toBeInTheDocument();
    });
  });

  describe('Create account tab', () => {
    it('shows the sign-up heading and button, and the password hint linked to the field', async () => {
      const user = userEvent.setup();
      renderLoginPage();

      await user.click(screen.getByRole('tab', { name: 'Create account' }));

      expect(
        screen.getByRole('heading', { level: 1, name: 'Create your account' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Create account' }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
        'At least 8 characters.',
      );
      expect(screen.getByLabelText('Password')).toHaveAttribute(
        'autocomplete',
        'new-password',
      );
    });
  });

  describe('validation', () => {
    it('shows both errors after an empty submit, focuses Email and sends no request', async () => {
      const user = userEvent.setup();
      let requests = 0;
      server.use(
        loginSucceeds(TOKEN, () => {
          requests += 1;
        }),
      );
      renderLoginPage();

      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(await screen.findByText('Enter your email.')).toBeInTheDocument();
      expect(screen.getByText('Enter your password.')).toBeInTheDocument();
      expect(screen.getByLabelText('Email')).toHaveFocus();
      expect(requests).toBe(0);
    });

    it('asks for at least 8 characters on sign-up and sends no request', async () => {
      const user = userEvent.setup();
      let requests = 0;
      server.use(
        http.post(REGISTER_URL, () => {
          requests += 1;
          return HttpResponse.json({}, { status: 201 });
        }),
      );
      renderLoginPage();
      await user.click(screen.getByRole('tab', { name: 'Create account' }));

      await submitForm(user, { password: 'short7c', button: 'Create account' });

      expect(
        await screen.findByText('Use at least 8 characters.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Password')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(requests).toBe(0);
    });
  });

  describe('server answers', () => {
    it('shows the sign-in error as an alert and keeps the typed email', async () => {
      const user = userEvent.setup();
      server.use(
        authFails(LOGIN_URL, 401, 'unauthenticated', {
          detail: 'Invalid email or password.',
        }),
      );
      renderLoginPage();

      await submitForm(user);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(SIGN_IN_ERROR);
      expect(alert).toHaveTextContent('Check them and try again.');
      expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    });

    it('puts the taken-email answer of sign-up on the Email field and focuses it', async () => {
      const user = userEvent.setup();
      server.use(authFails(REGISTER_URL, 409, 'conflict'));
      renderLoginPage();
      await user.click(screen.getByRole('tab', { name: 'Create account' }));

      await submitForm(user, { button: 'Create account' });

      expect(
        await screen.findByText(
          'This email is already registered. Sign in instead.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Email')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(screen.getByLabelText('Email')).toHaveFocus();
    });

    it('shows the too-many-attempts alert on 429', async () => {
      const user = userEvent.setup();
      server.use(
        authFails(LOGIN_URL, 429, 'rate-limited', { retryAfterSeconds: 60 }),
      );
      renderLoginPage();

      await submitForm(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Too many attempts. Wait a minute and try again.',
      );
    });

    it('puts a server field error on its field by the pointer and keeps the values', async () => {
      const user = userEvent.setup();
      server.use(
        authFails(LOGIN_URL, 400, 'validation-error', {
          errors: [
            { pointer: '#/email', detail: 'This address is not accepted.' },
          ],
        }),
      );
      renderLoginPage();

      await submitForm(user);

      expect(
        await screen.findByText('This address is not accepted.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Email')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    });

    it('shows the field error and a form alert when the 400 also names a field the form does not have', async () => {
      const user = userEvent.setup();
      server.use(
        authFails(LOGIN_URL, 400, 'validation-error', {
          errors: [
            { pointer: '#/email', detail: 'This address is not accepted.' },
            { pointer: '#/company', detail: 'Unknown field.' },
          ],
        }),
      );
      renderLoginPage();

      await submitForm(user);

      expect(
        await screen.findByText('This address is not accepted.'),
      ).toBeInTheDocument();
      // The field error is an alert too, so the form alert is found among all of them.
      expect(
        screen.getAllByRole('alert').map((node) => node.textContent),
      ).toContain(
        'Some details could not be accepted. Check the highlighted fields and try again.',
      );
      expect(screen.getByLabelText('Email')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });

    it('shows the unexpected message, and no field error, for a 400 that names no field of the form', async () => {
      const user = userEvent.setup();
      server.use(
        authFails(LOGIN_URL, 400, 'validation-error', {
          errors: [{ pointer: '#/company', detail: 'Unknown field.' }],
        }),
      );
      renderLoginPage();

      await submitForm(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'We could not complete the request. Try again in a moment.',
      );
      expect(screen.getByLabelText('Email')).not.toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });

    it('does not blame the password when the account load is refused right after a good sign-in', async () => {
      const user = userEvent.setup();
      let refreshRequests = 0;
      let logoutRequests = 0;
      server.use(
        loginSucceeds(TOKEN),
        http.get(ME_URL, () => unauthenticatedResponse(ME_URL)),
        refreshFails(() => {
          refreshRequests += 1;
        }),
        logoutSucceeds(() => {
          logoutRequests += 1;
        }),
      );
      renderLoginPage();

      await submitForm(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'We could not complete the request. Try again in a moment.',
      );
      expect(screen.queryByText(SIGN_IN_ERROR)).not.toBeInTheDocument();
      expect(refreshRequests).toBe(1);
      expect(logoutRequests).toBe(1);
      expect(getAccessToken()).toBeNull();
    });

    it('shows the unavailable message on 503', async () => {
      const user = userEvent.setup();
      server.use(authFails(LOGIN_URL, 503, 'service-unavailable'));
      renderLoginPage();

      await submitForm(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The service is temporarily unavailable. Try again in a moment.',
      );
    });

    it('shows the generic message when the request never reaches the server, and logs no password', async () => {
      const user = userEvent.setup();
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      server.use(http.post(LOGIN_URL, () => HttpResponse.error()));
      renderLoginPage();

      await submitForm(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Something went wrong. Check your connection and try again.',
      );
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain(PASSWORD);
    });

    it('marks the button busy while the request is pending', async () => {
      const user = userEvent.setup();
      let releaseLogin: () => void = () => {};
      const loginAnswered = new Promise<void>((resolve) => {
        releaseLogin = resolve;
      });
      server.use(
        http.post(LOGIN_URL, async () => {
          await loginAnswered;
          return HttpResponse.json({
            accessToken: TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        }),
        meReturns(buildUser({ email: EMAIL })),
      );
      renderLoginPage();

      await submitForm(user);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute(
          'aria-busy',
          'true',
        );
      });
      await act(async () => {
        releaseLogin();
      });
      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
    });
  });

  describe('tabs during a request', () => {
    it('locks the tabs while the sign-in is pending and still lands on the board', async () => {
      const user = userEvent.setup();
      let releaseLogin: () => void = () => {};
      const loginAnswered = new Promise<void>((resolve) => {
        releaseLogin = resolve;
      });
      server.use(
        http.post(LOGIN_URL, async () => {
          await loginAnswered;
          return HttpResponse.json({
            accessToken: TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        }),
        meReturns(buildUser({ email: EMAIL })),
      );
      const { router } = renderLoginPage();

      await submitForm(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute(
          'aria-busy',
          'true',
        );
      });
      const createTab = screen.getByRole('tab', { name: 'Create account' });
      expect(createTab).toBeDisabled();
      await user.click(createTab);

      expect(screen.getByRole('tab', { name: 'Sign in' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
      ).toBeInTheDocument();

      await act(async () => {
        releaseLogin();
      });
      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });
  });

  describe('after sign-in', () => {
    beforeEach(() => {
      server.use(loginSucceeds(TOKEN), meReturns(buildUser({ email: EMAIL })));
    });

    it('goes to the board, replaces the sign-in entry and shows the account', async () => {
      const user = userEvent.setup();
      const { router } = renderLoginPage();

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
      const { router } = renderLoginPage([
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
      const { router } = renderLoginPage([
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
      const { router } = renderLoginPage([
        { pathname: '/login', state: { from: { pathname: '/login' } } },
      ]);

      await submitForm(user);

      expect(
        await screen.findByText(`Signed in as ${EMAIL}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });
  });
});
