import { setupServer } from 'msw/node';
import { boardReturns, buildBoard } from './handlers/board';

/**
 * MSW server for component tests. The initial handler answers `GET /board` with an empty board:
 * RootLayout.test.tsx and routes.test.tsx render the real board page, and the menu of the app
 * shell requests the board too. A test that cares about board content sets its own handler with
 * `server.use`; `resetHandlers` brings this one back after each test.
 */
export const server = setupServer(boardReturns(buildBoard()));
