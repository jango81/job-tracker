import { screen } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  BOARD_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [{ path: '/', Component: BoardPage }];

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
    const { queryClient } = renderRoutes(routes);
    expect(await screen.findByText('1 active application')).toBeInTheDocument();

    // Answers only after the test ends, so the refetch is still running when it checks.
    holdBoard();
    void queryClient.refetchQueries({ queryKey: ['board'] });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('1 active application')).toBeInTheDocument();
  });
});
