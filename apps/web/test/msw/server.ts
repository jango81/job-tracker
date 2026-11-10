import { setupServer } from 'msw/node';

/** MSW server for component tests; each test adds its handlers with `server.use`. */
export const server = setupServer();
