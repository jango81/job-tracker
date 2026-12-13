import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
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

describe('BoardPage', () => {
  it('counts the active applications and leaves out the rejected ones', async () => {
    server.use(
      boardReturns(
        buildBoard({
          applied: [buildBoardCard(), buildBoardCard()],
          interview: [buildBoardCard()],
          rejected: [buildBoardCard()],
        }),
      ),
    );

    renderRoutes(routes);

    expect(
      await screen.findByText('3 active applications'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
  });

  it('uses the singular form for one active application', async () => {
    server.use(boardReturns(buildBoard({ applied: [buildBoardCard()] })));

    renderRoutes(routes);

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
  });

  it('shows the heading and a loading status while the board is on its way', async () => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(BOARD_URL, async () => {
        await released;
        return HttpResponse.json(buildBoard());
      }),
    );

    renderRoutes(routes);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Loading your board…',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/active application/)).not.toBeInTheDocument();

    release();

    expect(
      await screen.findByText('0 active applications'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks the user to check the connection and reload when the board fails to load', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    renderRoutes(routes);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load your board. Check your connection and reload the page.',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/active application/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /retry/i }),
    ).not.toBeInTheDocument();
  });

  it('keeps the cached board on screen when a background refetch fails', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    const { queryClient } = renderRoutes(routes, {
      seed: (client) => {
        client.setQueryData(
          ['board'],
          buildBoard({
            applied: [buildBoardCard(), buildBoardCard()],
          }),
        );
      },
    });

    await waitFor(() => {
      expect(queryClient.getQueryState(['board'])?.status).toBe('error');
    });
    expect(screen.getByText('2 active applications')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
