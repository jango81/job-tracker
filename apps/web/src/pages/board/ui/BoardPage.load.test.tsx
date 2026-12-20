import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager, useIsFetching } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { problemResponse } from '../../../../test/msw/handlers/auth';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [{ path: '/', Component: BoardPage }];

// The board with a line next to it that says when the board query is fetching, so a test can wait
// until a refetch has reached the screen.
function BoardWithFetchProbe() {
  const fetching = useIsFetching({ queryKey: ['board'] });
  return (
    <>
      <p>{fetching > 0 ? 'Board refetching' : 'Board idle'}</p>
      <BoardPage />
    </>
  );
}
const probeRoutes = [{ path: '/', Component: BoardWithFetchProbe }];

// A load that never answers, so the first load stays on screen.
function holdBoard() {
  server.use(http.get(BOARD_URL, () => new Promise(() => undefined)));
}

describe('BoardPage first load', () => {
  it('shows the skeleton as a loading status, with the heading, while the first load runs', async () => {
    holdBoard();

    renderRoutes(routes);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Loading your board…',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no loading status while a background refetch runs over the board on screen', async () => {
    server.use(boardReturns(buildBoard({ applied: [buildBoardCard()] })));
    const { queryClient } = renderRoutes(probeRoutes);
    expect(await screen.findByText('1 active application')).toBeInTheDocument();

    // Answers only after the test ends, so the refetch is still running when it checks.
    holdBoard();
    void queryClient.refetchQueries({ queryKey: ['board'] });
    // The refetch is on screen only once the probe shows it; the check runs after that.
    expect(await screen.findByText('Board refetching')).toBeInTheDocument();

    expect(screen.queryByText('Loading your board…')).not.toBeInTheDocument();
    expect(screen.getByText('1 active application')).toBeInTheDocument();
  });
});

const FAILURE = () => problemResponse(500, 'internal-error', BOARD_URL);

function user() {
  return userEvent.setup();
}

function tryAgain() {
  return screen.getByRole('button', { name: 'Try again' });
}

describe('BoardPage failed first load', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('loads the board when Try again is pressed', async () => {
    let requests = 0;
    server.use(
      http.get(BOARD_URL, () => {
        requests += 1;
        return requests === 1
          ? FAILURE()
          : HttpResponse.json(buildBoard({ applied: [buildBoardCard()] }));
      }),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');

    await user().click(tryAgain());

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(requests).toBe(2);
  });

  it('keeps the panel and the focused button while a retry runs, and ignores a second press', async () => {
    let requests = 0;
    server.use(
      http.get(BOARD_URL, () => {
        requests += 1;
        return requests === 1 ? FAILURE() : new Promise(() => undefined);
      }),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');
    const button = tryAgain();

    await user().click(button);

    await waitFor(() => {
      expect(button).toHaveAttribute('aria-busy', 'true');
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your board',
    );
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');

    await user().click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(requests).toBe(2);
  });

  it('announces a second failure again and leaves the button enabled', async () => {
    server.use(http.get(BOARD_URL, () => FAILURE()));
    renderRoutes(routes);
    const firstAlert = await screen.findByRole('alert');
    await user().click(tryAgain());

    await waitFor(() => {
      expect(screen.getByRole('alert')).not.toBe(firstAlert);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your board',
    );
    expect(tryAgain()).not.toHaveAttribute('aria-busy');
    expect(tryAgain()).not.toHaveAttribute('aria-disabled');
  });

  it('moves the focus to the heading when the retry succeeds and the button had focus', async () => {
    let requests = 0;
    server.use(
      http.get(BOARD_URL, () => {
        requests += 1;
        return requests === 1
          ? FAILURE()
          : HttpResponse.json(buildBoard({ applied: [buildBoardCard()] }));
      }),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');

    await user().click(tryAgain());

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toHaveFocus();
  });

  it('leaves the focus where the user moved it when the retry succeeds', async () => {
    let requests = 0;
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        requests += 1;
        if (requests === 1) return FAILURE();
        await released;
        return HttpResponse.json(buildBoard({ applied: [buildBoardCard()] }));
      }),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');
    await user().click(tryAgain());
    await waitFor(() => {
      expect(tryAgain()).toHaveAttribute('aria-busy', 'true');
    });

    // The user moves on while the retry runs: the floating New button is next in the tab order.
    act(() => {
      screen.getByRole('link', { name: 'New application' }).focus();
    });
    act(() => {
      release();
    });

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New application' })).toHaveFocus();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).not.toHaveFocus();
  });

  it('shows the error, not a skeleton, when the first load cannot run offline', async () => {
    onlineManager.setOnline(false);
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your board',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('BoardPage offline first load', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('says the board loads on reconnect when the first load starts offline', async () => {
    onlineManager.setOnline(false);
    renderRoutes(routes);

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent(
      'You are offline. The board loads when you reconnect.',
    );
    expect(alert).not.toHaveTextContent('Check your connection');
  });

  it('switches to the offline text when Try again is pressed without a connection', async () => {
    server.use(http.get(BOARD_URL, () => FAILURE()));
    renderRoutes(routes);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check your connection and try again.',
    );
    act(() => {
      onlineManager.setOnline(false);
    });

    await user().click(tryAgain());

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'You are offline. The board loads when you reconnect.',
      );
    });
    expect(tryAgain()).toHaveFocus();
  });

  it('keeps the error panel, the busy button and its focus when the connection returns and the retry runs', async () => {
    onlineManager.setOnline(false);
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await released;
        return HttpResponse.json(buildBoard({ applied: [buildBoardCard()] }));
      }),
    );
    renderRoutes(routes);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your board',
    );
    await user().click(tryAgain());

    // The connection returns: the paused load runs again and is held by the server.
    act(() => {
      onlineManager.setOnline(true);
    });

    await waitFor(() => {
      expect(tryAgain()).toHaveAttribute('aria-busy', 'true');
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your board',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(tryAgain()).toHaveFocus();

    act(() => {
      release();
    });

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toHaveFocus();
  });

  it('does not take the focus from the link the user moved to while the connection returns', async () => {
    onlineManager.setOnline(false);
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await released;
        return HttpResponse.json(buildBoard({ applied: [buildBoardCard()] }));
      }),
    );
    renderRoutes(routes);
    await screen.findByRole('alert');
    // The button had the focus before the user moved on.
    await user().click(tryAgain());

    act(() => {
      onlineManager.setOnline(true);
    });
    await waitFor(() => {
      expect(tryAgain()).toHaveAttribute('aria-busy', 'true');
    });
    act(() => {
      screen.getByRole('link', { name: 'New application' }).focus();
    });
    act(() => {
      release();
    });

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New application' })).toHaveFocus();
  });
});
