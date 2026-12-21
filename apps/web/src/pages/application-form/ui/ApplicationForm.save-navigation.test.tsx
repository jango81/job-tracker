import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  applicationKeys,
  type Application,
  useBoard,
} from '@/entities/application';
import type { RequestObserver } from '../../../../test/msw/handlers/auth';
import {
  APPLICATION_URL,
  applicationReturns,
  buildApplication,
  createFails,
  createSucceeds,
  updateSucceeds,
} from '../../../../test/msw/handlers/application';
import { boardReturns, buildBoard } from '../../../../test/msw/handlers/board';
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationFormPage } from './ApplicationFormPage';

const NEW_ID = '7d1f0c2e-3a4b-4c5d-8e6f-901234567890';
const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const EDIT_PATH = `/applications/${APPLICATION_ID}/edit`;
const CREATE_PATH = '/applications/new?stage=applied';

const SAVED = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
  vacancyUrl: 'https://lumo.example/jobs/1',
  status: 'interview',
});

/** Opens and releases a gate: a promise that a test holds until it decides to continue. */
function gate(): { wait: Promise<void>; open: () => void } {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

function DetailPage() {
  return <h1>Application detail</h1>;
}

function BoardPage() {
  useBoard();
  return <h1>Board</h1>;
}

/**
 * The app's routes, with the board query seeded so its invalidation is visible. The detail route
 * can be replaced, for example by a lazy route that a test holds.
 */
function renderFlow(
  entries: string[],
  detail: RouteObject = { path: '/applications/:id', element: <DetailPage /> },
  board: RouteObject = { path: '/', element: <BoardPage /> },
) {
  return renderRoutes(
    [
      board,
      {
        path: '/applications/new',
        element: <ApplicationFormPage mode="create" />,
      },
      detail,
      {
        path: '/applications/:id/edit',
        element: <ApplicationFormPage mode="edit" />,
      },
    ],
    {
      initialEntries: entries,
      seed: (queryClient) =>
        queryClient.setQueryData(applicationKeys.board(), buildBoard()),
    },
  );
}

async function fillCompanyAndRole(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    await screen.findByRole('textbox', { name: 'Company' }),
    'Lumo Health',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Role' }),
    'Software Engineer',
  );
}

/** Records the parsed body of each request that reaches the handler. */
function recordBody(bodies: unknown[]): RequestObserver {
  return async (request) => {
    bodies.push(await request.json());
  };
}

/** Answers the first `GET /applications/:id` at once, and every later one when `gate` opens. */
function holdRefetch(
  application: typeof SAVED,
  hold: Promise<void>,
): HttpHandler {
  let reads = 0;
  return http.get(APPLICATION_URL, async () => {
    reads += 1;
    if (reads > 1) {
      await hold;
    }
    return HttpResponse.json({ ...application, contacts: [] });
  });
}

describe('ApplicationForm save navigation on create', () => {
  it('opens the detail page of the saved application, replacing the form, and Back skips the form', async () => {
    const user = userEvent.setup();
    server.use(
      boardReturns(buildBoard()),
      createSucceeds(buildApplication({ id: NEW_ID })),
    );
    const { router, queryClient } = renderFlow(['/', CREATE_PATH]);
    await fillCompanyAndRole(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/applications/${NEW_ID}`);
    expect(
      queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
    ).toBe(true);

    await router.navigate(-1);

    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('ApplicationForm save navigation on edit', () => {
  it('opens the detail page of that application, and Back does not show the form', async () => {
    const user = userEvent.setup();
    const updated = { ...SAVED, role: 'Backend Developer' };
    let detailReads = 0;
    server.use(
      boardReturns(buildBoard()),
      http.get(APPLICATION_URL, () => {
        detailReads += 1;
        // The load gets the old role; a read after the save gets the saved one.
        const application = detailReads === 1 ? SAVED : updated;
        return HttpResponse.json({ ...application, contacts: [] });
      }),
      updateSucceeds(updated),
    );
    const { router, queryClient } = renderFlow(['/', EDIT_PATH]);
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.clear(role);
    await user.type(role, 'Backend Developer');

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      `/applications/${APPLICATION_ID}`,
    );
    expect(
      queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
    ).toBe(true);
    // The load was the first read; the save invalidated the detail, so it was read again.
    await waitFor(() => expect(detailReads).toBe(2));
    // The detail page must not show the old role as fresh: the cache holds the saved role.
    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.role,
    ).toBe('Backend Developer');

    await router.navigate(-1);

    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: 'Role' }),
    ).not.toBeInTheDocument();
  });

  it('shows the saved values when the edit form is reopened while the refetch is held, and the next save sends them', async () => {
    const user = userEvent.setup();
    const hold = gate();
    const patches: unknown[] = [];
    const updated = { ...SAVED, role: 'Backend Developer' };
    server.use(
      boardReturns(buildBoard()),
      holdRefetch(SAVED, hold.wait),
      updateSucceeds(updated, recordBody(patches)),
    );
    const { router } = renderFlow(['/', EDIT_PATH]);
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.clear(role);
    await user.type(role, 'Backend Developer');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();

    await router.navigate(EDIT_PATH);

    expect(await screen.findByRole('textbox', { name: 'Role' })).toHaveValue(
      'Backend Developer',
    );
    const company = screen.getByRole('textbox', { name: 'Company' });
    await user.clear(company);
    await user.type(company, 'Lumo Labs');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toMatchObject({
      company: 'Lumo Labs',
      role: 'Backend Developer',
    });
    hold.open();
  });

  it('opens the detail page without waiting for a pending refetch of the application', async () => {
    const user = userEvent.setup();
    const hold = gate();
    server.use(
      boardReturns(buildBoard()),
      holdRefetch(SAVED, hold.wait),
      updateSucceeds({ ...SAVED, role: 'Backend Developer' }),
    );
    const { router } = renderFlow(['/', EDIT_PATH]);
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.clear(role);
    await user.type(role, 'Backend Developer');

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    // The refetch of the detail is still held, and the navigation does not wait for it.
    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      `/applications/${APPLICATION_ID}`,
    );
    hold.open();
  });
});

describe('ApplicationForm save submit lock', () => {
  it('sends one POST for a second click and an Enter while the detail page is still loading', async () => {
    const user = userEvent.setup();
    const hold = gate();
    let posts = 0;
    server.use(
      boardReturns(buildBoard()),
      createSucceeds(buildApplication({ id: NEW_ID }), () => {
        posts += 1;
      }),
    );
    const { router } = renderFlow(['/', CREATE_PATH], {
      path: '/applications/:id',
      lazy: async () => {
        await hold.wait;
        return { Component: DetailPage };
      },
    });
    await fillCompanyAndRole(user);
    const button = screen.getByRole('button', { name: 'Add to board' });
    await user.click(button);
    // The router is loading the lazy detail route: the save has succeeded.
    await waitFor(() => expect(router.state.navigation.state).toBe('loading'));

    await user.click(button);
    await user.click(screen.getByRole('textbox', { name: 'Company' }));
    await user.keyboard('{Enter}');

    expect(button).toHaveAttribute('aria-busy', 'true');
    hold.open();
    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('keeps the form and the values when the save fails, with no navigation', async () => {
    const user = userEvent.setup();
    server.use(boardReturns(buildBoard()), createFails());
    const { router } = renderFlow(['/', CREATE_PATH]);
    await fillCompanyAndRole(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/applications/new');
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
  });
});

describe('ApplicationForm save when the user leaves', () => {
  it('stays on the board when Cancel is used while an edit is pending, and the detail holds the saved values', async () => {
    const user = userEvent.setup();
    installDesktopLayout();
    const hold = gate();
    let boardRequests = 0;
    const updated = { ...SAVED, role: 'Backend Developer' };
    server.use(
      boardReturns(buildBoard(), () => {
        boardRequests += 1;
      }),
      applicationReturns(SAVED),
      updateSucceeds(updated, () => hold.wait),
    );
    const { router, queryClient } = renderFlow(['/', EDIT_PATH]);
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.clear(role);
    await user.type(role, 'Backend Developer');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
    const boardRequestsBeforeSave = boardRequests;

    hold.open();

    await waitFor(() =>
      expect(boardRequests).toBeGreaterThan(boardRequestsBeforeSave),
    );
    expect(router.state.location.pathname).toBe('/');
    expect(
      queryClient.getQueryState(applicationKeys.detail(APPLICATION_ID))
        ?.isInvalidated,
    ).toBe(true);
    expect(
      queryClient.getQueryData<Application>(
        applicationKeys.detail(APPLICATION_ID),
      )?.role,
    ).toBe('Backend Developer');
  });

  it('stays on the page the user chose when the save answers while that page is still loading', async () => {
    const user = userEvent.setup();
    installDesktopLayout();
    const boardChunk = gate();
    const saveAnswer = gate();
    server.use(
      createSucceeds(buildApplication({ id: NEW_ID }), () => saveAnswer.wait),
    );
    const { router, queryClient } = renderFlow(['/', CREATE_PATH], undefined, {
      path: '/',
      lazy: async () => {
        await boardChunk.wait;
        return { Component: BoardPage };
      },
    });
    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    await waitFor(() => expect(router.state.navigation.state).toBe('loading'));

    saveAnswer.open();
    // The save has answered once its board invalidation has started.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(applicationKeys.board())?.isInvalidated,
      ).toBe(true),
    );
    boardChunk.open();

    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.queryByRole('heading', { name: 'Application detail' }),
    ).not.toBeInTheDocument();
  });

  it('stays on the board when Cancel is used while the save is pending, and still invalidates the board', async () => {
    const user = userEvent.setup();
    installDesktopLayout();
    const hold = gate();
    let boardRequests = 0;
    server.use(
      boardReturns(buildBoard(), () => {
        boardRequests += 1;
      }),
      createSucceeds(buildApplication({ id: NEW_ID }), () => hold.wait),
    );
    const { router } = renderFlow(['/', CREATE_PATH]);
    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
    const boardRequestsBeforeSave = boardRequests;

    hold.open();

    // The board is refetched because the save invalidated it, and the user stays where they left.
    await waitFor(() =>
      expect(boardRequests).toBeGreaterThan(boardRequestsBeforeSave),
    );
    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.queryByRole('heading', { name: 'Application detail' }),
    ).not.toBeInTheDocument();
  });
});
