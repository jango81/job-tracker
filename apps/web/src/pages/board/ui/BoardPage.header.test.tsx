import { screen } from '@testing-library/react';
import { http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { installDesktopLayout } from '../../../../test/match-media';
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

function newApplicationLink() {
  return screen.getByRole('link', { name: 'New application' });
}

describe('BoardPage header', () => {
  beforeEach(() => {
    installDesktopLayout();
  });

  it('links the New application button to the form while the board loads', () => {
    server.use(http.get(BOARD_URL, () => new Promise(() => undefined)));

    renderRoutes(routes);

    expect(newApplicationLink()).toHaveAttribute('href', '/applications/new');
  });

  it('keeps the New application button when the board fails to load', async () => {
    server.use(
      http.get(BOARD_URL, () =>
        problemResponse(500, 'internal-error', BOARD_URL),
      ),
    );

    renderRoutes(routes);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(newApplicationLink()).toHaveAttribute('href', '/applications/new');
  });

  it('shows the New application button on a board with applications', async () => {
    server.use(boardReturns(buildBoard({ applied: [buildBoardCard()] })));

    renderRoutes(routes);

    expect(await screen.findByText('1 active application')).toBeInTheDocument();
    expect(newApplicationLink()).toHaveAttribute('href', '/applications/new');
  });
});
