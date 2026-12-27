import { onlineManager } from '@tanstack/react-query';
import { StrictMode } from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { Outlet, type RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applicationKeys,
  applicationWriteKeys,
  useBoard,
} from '@/entities/application';
import { endTokenSession } from '@/shared/api';
import {
  APPLICATION_URL,
  applicationNotFound,
  buildApplication,
  buildStatusChange,
  deleteFails,
  deleteNotFound,
  deleteRateLimited,
  deleteUnreachable,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import {
  BOARD_URL,
  buildBoard,
  buildBoardCard,
  MOVE_URL,
} from '../../../../test/msw/handlers/board';
import { buildContactList } from '../../../../test/msw/handlers/contacts';
import { problemResponse } from '../../../../test/msw/handlers/auth';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const DELETE_URL = `/api/v1/applications/${APPLICATION_ID}`;
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;

const SAVED = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
  status: 'interview',
});
const CREATED_IN_APPLIED = buildStatusChange({
  fromStatus: null,
  toStatus: 'applied',
  changedAt: '2026-11-07T10:15:30.000Z',
});
const CARD = buildBoardCard({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
});
/** The board before the delete: the card is in its stage. */
const BOARD_WITH_CARD = buildBoard({ interview: [CARD] });
/** The board once the application is deleted. */
const BOARD_WITHOUT_CARD = buildBoard();

const DIALOG_TITLE = 'Delete this application?';
const DELETING_TEXT = 'Deleting…';
const FALLBACK_ALERT = 'We could not delete the application. Try again.';
const NETWORK_ALERT =
  'Could not reach the server. Check your connection and try again.';
const RATE_LIMITED_ALERT = 'Too many requests. Wait a minute and try again.';

/** A promise that the test settles, to hold a response open. */
function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { open: () => release(), opened };
}

type Gate = ReturnType<typeof gate>;

/**
 * What the server has: the application and the board change once a delete succeeds. A test reads
 * the detail and the board as the server holds them at that moment.
 */
let serverDeleted = false;

/** The API's answer to `DELETE`: 204, and the application is gone from then on. */
function serveDelete({
  hold,
  onRequest,
}: {
  hold?: Gate;
  onRequest?: (path: string) => void;
} = {}): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    onRequest?.(new URL(request.url).pathname);
    await hold?.opened;
    serverDeleted = true;
    return new HttpResponse(null, { status: 204 });
  });
}

/** The layout of the signed-in pages: its `main` is where the focus goes after a delete. */
function Shell() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Outlet />
    </main>
  );
}

/** A board stand-in that reads the cached board through `useBoard`, as the real board does. */
function BoardStub() {
  const board = useBoard();
  const cards = board.data?.columns.flatMap((column) => column.cards) ?? [];
  return (
    <>
      <h1>Board</h1>
      <ul aria-label="Cards">
        {cards.map((card) => (
          <li key={card.id}>{card.company}</li>
        ))}
      </ul>
    </>
  );
}

interface RenderOptions {
  /** The board route is lazy-loaded and waits for this gate. */
  boardLazy?: Gate;
  /** The contacts route is lazy-loaded and waits for this gate. */
  contactsLazy?: Gate;
  /** Renders the detail page under StrictMode, so its effects run twice. */
  strict?: boolean;
  /** Puts the board with the card in the cache before anything mounts. */
  seedBoard?: boolean;
  /** Starts on the board instead of the detail page, so the board is mounted and loads. */
  startOnBoard?: boolean;
}

function renderDetail({
  boardLazy,
  contactsLazy,
  strict = false,
  seedBoard = false,
  startOnBoard = false,
}: RenderOptions = {}) {
  const boardRoute: RouteObject = boardLazy
    ? {
        path: '/',
        lazy: async () => {
          await boardLazy.opened;
          return { Component: BoardStub };
        },
      }
    : { path: '/', Component: BoardStub };
  const contactsRoute: RouteObject = contactsLazy
    ? {
        path: '/contacts',
        lazy: async () => {
          await contactsLazy.opened;
          return { Component: () => <h1>Contacts</h1> };
        },
      }
    : { path: '/contacts', element: <h1>Contacts</h1> };
  const detail = <ApplicationDetailPage />;
  return renderRoutes(
    [
      {
        Component: Shell,
        children: [
          boardRoute,
          contactsRoute,
          {
            path: '/applications/:id',
            element: strict ? <StrictMode>{detail}</StrictMode> : detail,
          },
        ],
      },
    ],
    {
      // The board is the first entry, so Back from the board has somewhere to go.
      initialEntries: startOnBoard ? ['/'] : ['/', DETAIL_PATH],
      seed: (queryClient) => {
        if (seedBoard) {
          queryClient.setQueryData(applicationKeys.board(), BOARD_WITH_CARD);
        }
      },
    },
  );
}

type User = ReturnType<typeof userEvent.setup>;

async function openDeleteDialog(user: User) {
  await user.click(await screen.findByRole('button', { name: 'More actions' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  return screen.findByRole('dialog', { name: DIALOG_TITLE });
}

async function pressDelete(user: User, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
}

function heading(name: string) {
  return screen.findByRole('heading', { level: 1, name });
}

/** Waits until the router shows the board, the page a delete leads to. */
async function expectLandedOnBoard() {
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Board' }),
  ).toBeInTheDocument();
}

function boardCards() {
  return within(screen.getByRole('list', { name: 'Cards' }));
}

/**
 * The page behind an open dialog is aria-hidden, so the check looks at every heading (`hidden`):
 * a check by role alone would pass while the dialog is open.
 */
function expectNoNotFoundFrame() {
  expect(
    screen.queryByRole('heading', {
      level: 1,
      name: 'Application not found',
      hidden: true,
    }),
  ).not.toBeInTheDocument();
}

describe('ApplicationDetailPage delete', () => {
  beforeEach(() => {
    serverDeleted = false;
    server.use(
      http.get(APPLICATION_URL, ({ request }) =>
        serverDeleted
          ? problemResponse(
              404,
              'application-not-found',
              new URL(request.url).pathname,
            )
          : HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
      http.get(BOARD_URL, () =>
        HttpResponse.json(serverDeleted ? BOARD_WITHOUT_CARD : BOARD_WITH_CARD),
      ),
      historyReturns([CREATED_IN_APPLIED]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('deletes the application and lands on the board of its stage, without it', async () => {
    const user = userEvent.setup();
    const deletes: string[] = [];
    server.use(serveDelete({ onRequest: (path) => deletes.push(path) }));
    const { router, queryClient } = renderDetail();
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toBe('?stage=interview');
    expect(deletes).toEqual([DELETE_URL]);
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
    await waitFor(() =>
      expect(boardCards().queryByText('Lumo Health')).not.toBeInTheDocument(),
    );
    // The page has left: its application and history are dropped, since loading them would be not found.
    expect(
      queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
  });

  it('lands on the board without the card while the board reload is held', async () => {
    const user = userEvent.setup();
    const reload = gate();
    server.use(
      serveDelete(),
      http.get(BOARD_URL, async () => {
        if (serverDeleted) await reload.opened;
        return HttpResponse.json(
          serverDeleted ? BOARD_WITHOUT_CARD : BOARD_WITH_CARD,
        );
      }),
    );
    const { queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
      BOARD_WITHOUT_CARD,
    );
    expect(boardCards().queryByText('Lumo Health')).not.toBeInTheDocument();
    reload.open();
  });

  it('does not bring the card back when a board load that was already running answers late', async () => {
    const user = userEvent.setup();
    const running = gate();
    let boardRequests = 0;
    server.use(
      serveDelete(),
      http.get(BOARD_URL, async () => {
        boardRequests += 1;
        // The body is the server state when the request arrives: the second load starts before the delete.
        const body = serverDeleted ? BOARD_WITHOUT_CARD : BOARD_WITH_CARD;
        if (boardRequests === 2) {
          await running.opened;
        }
        return HttpResponse.json(body);
      }),
    );
    // The board was loaded once and is not shown now; a refresh of it starts and is held.
    const { queryClient, router } = renderDetail({ startOnBoard: true });
    await waitFor(() => expect(boardRequests).toBe(1));
    await act(async () => {
      await router.navigate(DETAIL_PATH);
    });
    await heading('Software Engineer');
    const loading = queryClient.refetchQueries({
      queryKey: applicationKeys.board(),
      type: 'all',
    });
    await waitFor(() => expect(boardRequests).toBe(2));

    await pressDelete(user, await openDeleteDialog(user));
    await expectLandedOnBoard();
    // The board is mounted again after the delete and loads without the card. The held load answers last.
    await waitFor(() => expect(boardRequests).toBe(3));
    running.open();
    await act(async () => {
      await loading;
    });

    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
      BOARD_WITHOUT_CARD,
    );
    expect(boardCards().queryByText('Lumo Health')).not.toBeInTheDocument();
  });

  it('shows no not-found frame while the page waits for a lazy board route after the delete', async () => {
    const user = userEvent.setup();
    const board = gate();
    server.use(serveDelete());
    const { queryClient } = renderDetail({ boardLazy: board });
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));
    // The page stays on screen while the board chunk loads; a refetch now finds the application gone.
    server.use(applicationNotFound());
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });

    expectNoNotFoundFrame();
    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    board.open();
    await expectLandedOnBoard();
  });

  it('shows no not-found frame when a reload finds the application gone while the delete is pending', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { queryClient } = renderDetail();
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));
    server.use(applicationNotFound());
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
        exact: true,
      });
    });
    // The 404 has landed in the cache: only then can the absence of the not-found frame mean anything.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID))
          ?.status,
      ).toBe('error'),
    );

    expectNoNotFoundFrame();
    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    send.open();
    await expectLandedOnBoard();
  });

  it('replaces the deleted application entry, so Back does not return to it', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    const { router } = renderDetail();
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));
    await expectLandedOnBoard();
    await act(async () => {
      await router.navigate(-1);
    });

    expect(router.state.location.pathname).toBe('/');
    expectNoNotFoundFrame();
  });

  it('counts a 404 application-not-found as deleted and lands on the board', async () => {
    const user = userEvent.setup();
    server.use(deleteNotFound());
    const { router } = renderDetail();
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    expect(router.state.location.search).toBe('?stage=interview');
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
  });

  it.each([
    {
      name: 'a rate limit',
      handler: deleteRateLimited(),
      alert: RATE_LIMITED_ALERT,
      logged: false,
    },
    {
      name: 'a network failure',
      handler: deleteUnreachable(),
      alert: NETWORK_ALERT,
      logged: true,
    },
    {
      name: 'a server error',
      handler: deleteFails(),
      alert: FALLBACK_ALERT,
      logged: true,
    },
  ])(
    'keeps the dialog open with the alert after $name, and a second try works',
    async ({ handler, alert, logged }) => {
      const user = userEvent.setup();
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      server.use(handler);
      const { router } = renderDetail();
      await heading('Software Engineer');
      const dialog = await openDeleteDialog(user);

      await pressDelete(user, dialog);

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(alert);
      expect(
        screen.getByRole('dialog', { name: DIALOG_TITLE }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(DETAIL_PATH);

      const retry = gate();
      server.use(serveDelete({ hold: retry }));
      await pressDelete(user, dialog);
      // The alert clears when the second try starts, and does not come back while it is pending.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      retry.open();

      await expectLandedOnBoard();
      const failureLogs = consoleError.mock.calls.filter(
        ([message]) => message === 'application delete failed',
      );
      expect(failureLogs).toHaveLength(logged ? 1 : 0);
      expect(JSON.stringify(failureLogs)).not.toContain('Lumo Health');
    },
  );

  it('sends one request for two presses of Delete before the screen updates', async () => {
    const user = userEvent.setup();
    const send = gate();
    const requests: string[] = [];
    server.use(
      serveDelete({ hold: send, onRequest: (path) => requests.push(path) }),
    );
    renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    const deleteButton = within(dialog).getByRole('button', { name: 'Delete' });

    // Both presses land in one batch: the button has not re-rendered as busy between them.
    act(() => {
      fireEvent.click(deleteButton);
      fireEvent.click(deleteButton);
    });
    send.open();

    await expectLandedOnBoard();
    expect(requests).toEqual([DELETE_URL]);
  });

  it('keeps the dialog open and busy while the delete runs, and ignores Escape, Cancel, the close button and a click outside', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);
    const busy = within(dialog).getByRole('button', { name: 'Delete' });
    expect(busy).toHaveAttribute('aria-busy', 'true');

    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.pointerDown(document.body, { pointerType: 'mouse' });

    expect(
      screen.getByRole('dialog', { name: DIALOG_TITLE }),
    ).toBeInTheDocument();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    send.open();
    await expectLandedOnBoard();
  });

  it('sends a queued stage move first, shows no failure toast, and lands on the stage it moved to', async () => {
    const user = userEvent.setup();
    const move = gate();
    const order: string[] = [];
    server.use(
      http.patch(MOVE_URL, async () => {
        order.push('move sent');
        await move.opened;
        order.push('move answered');
        return HttpResponse.json({});
      }),
      serveDelete({ onRequest: (path) => order.push(path) }),
    );
    const { router } = renderDetail();
    await heading('Software Engineer');
    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    await user.click(screen.getByRole('option', { name: 'Offer' }));

    await pressDelete(user, await openDeleteDialog(user));
    move.open();

    await expectLandedOnBoard();
    expect(order).toEqual(['move sent', 'move answered', DELETE_URL]);
    expect(router.state.location.search).toBe('?stage=offer');
    expect(screen.queryByText(/Couldn't move/)).not.toBeInTheDocument();
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
  });

  it('shows the deleted toast but does not replace another navigation that is in progress', async () => {
    const user = userEvent.setup();
    const contacts = gate();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { queryClient, router } = renderDetail({ contactsLazy: contacts });
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await act(async () => {
      void router.navigate('/contacts');
    });
    await waitFor(() => expect(router.state.navigation.state).toBe('loading'));
    await pressDelete(user, dialog);

    send.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    contacts.open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Contacts' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/contacts');
    expect(router.state.location.search).toBe('');
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
  });

  it('still updates the board, and does not navigate, when the page was left while the delete was pending', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { router, queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);

    await act(async () => {
      await router.navigate('/contacts');
    });
    send.open();

    await waitFor(() =>
      expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
        BOARD_WITHOUT_CARD,
      ),
    );
    expect(router.state.location.pathname).toBe('/contacts');
    expect(screen.queryByText('Deleted Lumo Health.')).not.toBeInTheDocument();
    expect(
      queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID)),
    ).toBeUndefined();
  });

  it('lands on the board under StrictMode too', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    renderDetail({ strict: true });
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
  });

  it('moves the focus to the More actions button when the dialog is cancelled, and to main after a delete', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    renderDetail();
    await heading('Software Engineer');
    const moreActions = screen.getByRole('button', { name: 'More actions' });

    const dialog = await openDeleteDialog(user);
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.click(cancel);
    await waitFor(() => expect(moreActions).toHaveFocus());

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    await waitFor(() =>
      expect(document.getElementById('main-content')).toHaveFocus(),
    );
  });

  it('shows no failure when the session ends before a failed delete answers', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(
      http.delete(APPLICATION_URL, async ({ request }) => {
        await send.opened;
        return problemResponse(
          503,
          'service-unavailable',
          new URL(request.url).pathname,
        );
      }),
    );
    const { queryClient } = renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);

    endTokenSession();
    send.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(FALLBACK_ALERT)).not.toBeInTheDocument();
  });

  it('does not navigate, toast or change the board when the session ends before the delete answers', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { router, queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);

    endTokenSession();
    send.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    expect(router.state.location.pathname).toBe(DETAIL_PATH);
    expect(screen.queryByText('Deleted Lumo Health.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(queryClient.getQueryData(applicationKeys.board())).toEqual(
      BOARD_WITH_CARD,
    );
  });
});

describe('ApplicationDetailPage delete, review round 1', () => {
  beforeEach(() => {
    serverDeleted = false;
    server.use(
      http.get(APPLICATION_URL, ({ request }) =>
        serverDeleted
          ? problemResponse(
              404,
              'application-not-found',
              new URL(request.url).pathname,
            )
          : HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
      http.get(BOARD_URL, () =>
        HttpResponse.json(serverDeleted ? BOARD_WITHOUT_CARD : BOARD_WITH_CARD),
      ),
      historyReturns([CREATED_IN_APPLIED]),
    );
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it('forgets the successful delete when its page leaves', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    const { queryClient } = renderDetail();
    await heading('Software Engineer');
    await pressDelete(user, await openDeleteDialog(user));
    await expectLandedOnBoard();

    expect(
      queryClient.getMutationCache().findAll({
        mutationKey: applicationWriteKeys.delete,
      }),
    ).toHaveLength(0);
  });

  it('shows not found, not the placeholder, when the deleted application is opened again in the same tab', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    const { router } = renderDetail();
    await heading('Software Engineer');
    await pressDelete(user, await openDeleteDialog(user));
    await expectLandedOnBoard();

    await act(async () => {
      await router.navigate(DETAIL_PATH);
    });

    expect(await heading('Application not found')).toBeInTheDocument();
  });

  it('reloads the board and the application when a failed delete follows a stage move that was waiting', async () => {
    const user = userEvent.setup();
    const move = gate();
    const reload = gate();
    let deleteFailed = false;
    let applicationReloads = 0;
    server.use(
      http.patch(MOVE_URL, async () => {
        await move.opened;
        return HttpResponse.json({});
      }),
      http.delete(APPLICATION_URL, () => {
        deleteFailed = true;
        return problemResponse(
          503,
          'service-unavailable',
          `/api/v1/applications/${APPLICATION_ID}`,
        );
      }),
      http.get(APPLICATION_URL, async () => {
        if (deleteFailed) {
          applicationReloads += 1;
          await reload.opened;
        }
        return HttpResponse.json({ ...SAVED, contacts: [] });
      }),
    );
    // The board is in the cache, so an invalidation of it is visible.
    const { queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    await user.click(screen.getByRole('option', { name: 'Offer' }));
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);

    // The delete waits behind the move; the move settles while the delete is still pending.
    move.open();
    await waitFor(() => expect(deleteFailed).toBe(true));

    await waitFor(() => expect(applicationReloads).toBe(1));
    expect(
      queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
    ).toBe(true);
    // The dialog keeps its alert while the reload is held.
    expect(within(dialog).getByRole('alert')).toHaveTextContent(FALLBACK_ALERT);
    reload.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(FALLBACK_ALERT);
  });

  it('turns an open page into not found when a delete from the page before succeeds after the application was reopened', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { router, queryClient } = renderDetail();
    await heading('Software Engineer');
    await pressDelete(user, await openDeleteDialog(user));
    await act(async () => {
      await router.navigate('/contacts');
    });
    await act(async () => {
      await router.navigate(DETAIL_PATH);
    });
    expect(await heading('Software Engineer')).toBeInTheDocument();

    send.open();

    expect(await heading('Application not found')).toBeInTheDocument();
    expect(
      queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID))?.status,
    ).toBe('error');
  });

  it('counts the 404 of a second delete, sent from the reopened page, as deleted', async () => {
    const user = userEvent.setup();
    const send = gate();
    let deleteRequests = 0;
    server.use(
      http.delete(APPLICATION_URL, async () => {
        deleteRequests += 1;
        if (deleteRequests === 1) {
          await send.opened;
          serverDeleted = true;
          return new HttpResponse(null, { status: 204 });
        }
        return problemResponse(
          404,
          'application-not-found',
          `/api/v1/applications/${APPLICATION_ID}`,
        );
      }),
    );
    const { router } = renderDetail();
    await heading('Software Engineer');
    await pressDelete(user, await openDeleteDialog(user));
    await act(async () => {
      await router.navigate('/contacts');
    });
    await act(async () => {
      await router.navigate(DETAIL_PATH);
    });
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));
    send.open();

    await expectLandedOnBoard();
    expect(deleteRequests).toBe(2);
    expect(await screen.findByText('Deleted Lumo Health.')).toBeInTheDocument();
  });

  it('marks the cached board for a load after the delete', async () => {
    const user = userEvent.setup();
    const board = gate();
    server.use(serveDelete());
    const { queryClient } = renderDetail({ seedBoard: true, boardLazy: board });
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
      ).toBe(true),
    );
    board.open();
    await expectLandedOnBoard();
  });

  it('marks the cached contact list stale after the delete, since its contacts leave the list', async () => {
    const user = userEvent.setup();
    server.use(serveDelete());
    const { queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());

    await pressDelete(user, await openDeleteDialog(user));

    await expectLandedOnBoard();
    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('marks the cached contact list stale when the page was left while the delete was pending', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { router, queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    await pressDelete(user, await openDeleteDialog(user));

    await act(async () => {
      await router.navigate('/contacts');
    });
    send.open();

    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
      ).toBe(true),
    );
    expect(router.state.location.pathname).toBe('/contacts');
  });

  it('marks the cached contact list stale when the delete fails', async () => {
    const user = userEvent.setup();
    server.use(deleteFails());
    const { queryClient } = renderDetail({ seedBoard: true });
    await heading('Software Engineer');
    queryClient.setQueryData(applicationKeys.contacts(), buildContactList());
    const dialog = await openDeleteDialog(user);

    await pressDelete(user, dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      FALLBACK_ALERT,
    );
    expect(
      queryClient.getQueryState(applicationKeys.contacts())?.isInvalidated,
    ).toBe(true);
  });

  it('sends the delete while offline and shows the failure at once', async () => {
    const user = userEvent.setup();
    let requests = 0;
    server.use(
      deleteUnreachable(() => {
        requests += 1;
      }),
    );
    renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    act(() => {
      onlineManager.setOnline(false);
    });

    await pressDelete(user, dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      NETWORK_ALERT,
    );
    expect(requests).toBe(1);
  });

  it('keeps the dialog locked after a success while the board route is held', async () => {
    const user = userEvent.setup();
    const board = gate();
    server.use(serveDelete());
    renderDetail({ boardLazy: board });
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);

    await pressDelete(user, dialog);

    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Delete' }),
      ).toHaveAttribute('aria-busy', 'true'),
    );
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveAttribute('aria-disabled', 'true');
    board.open();
    await expectLandedOnBoard();
  });

  it('announces the pending delete in a status text, and Cancel is aria-disabled while it runs', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);

    await pressDelete(user, dialog);

    expect(within(dialog).getByRole('status')).toHaveTextContent(DELETING_TEXT);
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveAttribute('aria-disabled', 'true');
    send.open();
    await expectLandedOnBoard();
  });
});

describe('ApplicationDetailPage delete, review round 2', () => {
  beforeEach(() => {
    serverDeleted = false;
    server.use(
      http.get(APPLICATION_URL, ({ request }) =>
        serverDeleted
          ? problemResponse(
              404,
              'application-not-found',
              new URL(request.url).pathname,
            )
          : HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
      http.get(BOARD_URL, () =>
        HttpResponse.json(serverDeleted ? BOARD_WITHOUT_CARD : BOARD_WITH_CARD),
      ),
      historyReturns([CREATED_IN_APPLIED]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('moves the focus to main when a failed delete leaves the More actions button gone, and its reload finds the application gone', async () => {
    const user = userEvent.setup();
    let deleteFailed = false;
    server.use(
      http.delete(APPLICATION_URL, () => {
        deleteFailed = true;
        return HttpResponse.error();
      }),
      http.get(APPLICATION_URL, ({ request }) =>
        deleteFailed
          ? problemResponse(
              404,
              'application-not-found',
              new URL(request.url).pathname,
            )
          : HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
    );
    renderDetail();
    await heading('Software Engineer');

    await pressDelete(user, await openDeleteDialog(user));

    expect(await heading('Application not found')).toBeInTheDocument();
    await waitFor(() =>
      expect(document.getElementById('main-content')).toHaveFocus(),
    );
  });

  it('shows not found when the page opens during a pending delete and nothing is cached', async () => {
    const user = userEvent.setup();
    const send = gate();
    server.use(serveDelete({ hold: send }));
    const { router, queryClient } = renderDetail();
    await heading('Software Engineer');
    await pressDelete(user, await openDeleteDialog(user));
    await act(async () => {
      await router.navigate('/contacts');
    });
    // Nothing of the application is cached, and the server answers not found on the next load.
    queryClient.removeQueries({
      queryKey: applicationKeys.detail(APPLICATION_ID),
    });
    server.use(applicationNotFound());

    await act(async () => {
      await router.navigate(DETAIL_PATH);
    });

    expect(await heading('Application not found')).toBeInTheDocument();
    send.open();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });
});

describe('ApplicationDetailPage delete, closing right after Delete', () => {
  beforeEach(() => {
    serverDeleted = false;
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
      http.get(BOARD_URL, () => HttpResponse.json(BOARD_WITH_CARD)),
      historyReturns([CREATED_IN_APPLIED]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // No delay between the steps: the user events only await microtasks, so no task runs between the
  // press and the close. TanStack Query notifies its observers in a later task.
  const immediate = () => userEvent.setup({ delay: null });

  it.each([
    { name: 'Escape', close: (user: User) => user.keyboard('{Escape}') },
    {
      name: 'Cancel',
      close: (user: User, dialog: HTMLElement) =>
        user.click(within(dialog).getByRole('button', { name: 'Cancel' })),
    },
    {
      name: 'the close button',
      close: (user: User, dialog: HTMLElement) =>
        user.click(within(dialog).getByRole('button', { name: 'Close' })),
    },
  ])(
    'keeps the dialog open when $name follows Delete with no task in between',
    async ({ close }) => {
      const send = gate();
      server.use(serveDelete({ hold: send }));
      const { queryClient } = renderDetail();
      await heading('Software Engineer');
      const dialog = await openDeleteDialog(userEvent.setup());
      const user = immediate();

      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await close(user, dialog);

      expect(
        screen.getByRole('dialog', { name: DIALOG_TITLE }),
      ).toBeInTheDocument();
      send.open();
      await expectLandedOnBoard();
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    },
  );

  it('closes again with Escape after a failed delete', async () => {
    const user = userEvent.setup();
    server.use(deleteUnreachable());
    renderDetail();
    await heading('Software Engineer');
    const dialog = await openDeleteDialog(user);
    await pressDelete(user, dialog);
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('dialog', { name: DIALOG_TITLE }),
    ).not.toBeInTheDocument();
  });
});

describe('ApplicationDetailPage delete, a close in the same task as Delete', () => {
  beforeEach(() => {
    serverDeleted = false;
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.json({ ...SAVED, contacts: [] }),
      ),
      http.get(BOARD_URL, () => HttpResponse.json(BOARD_WITH_CARD)),
      historyReturns([CREATED_IN_APPLIED]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Native calls and events, with no await and no act between them: the state of the mutation is
  // not yet notified to the dialog, so only a synchronous guard can keep it open.
  it.each([
    {
      name: 'the close button',
      close: (dialog: HTMLElement) => {
        within(dialog).getByRole('button', { name: 'Close' }).click();
      },
    },
    {
      name: 'Cancel',
      close: (dialog: HTMLElement) => {
        within(dialog).getByRole('button', { name: 'Cancel' }).click();
      },
    },
    {
      name: 'Escape',
      close: () => {
        const target = document.activeElement ?? document.body;
        target.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        );
      },
    },
  ])(
    'keeps the dialog open when $name runs in the same task as Delete',
    async ({ close }) => {
      const user = userEvent.setup();
      const send = gate();
      server.use(serveDelete({ hold: send }));
      const { queryClient } = renderDetail();
      await heading('Software Engineer');
      const dialog = await openDeleteDialog(user);
      const deleteButton = within(dialog).getByRole('button', {
        name: 'Delete',
      });

      act(() => {
        deleteButton.click();
        close(dialog);
      });

      expect(
        screen.getByRole('dialog', { name: DIALOG_TITLE }),
      ).toBeInTheDocument();
      send.open();
      await expectLandedOnBoard();
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    },
  );
});
