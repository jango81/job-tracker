import { setupServer } from 'msw/node';
import { boardReturns, buildBoard } from './handlers/board';
import { buildContactList, contactsReturns } from './handlers/contacts';
import { availabilityDisabled } from './handlers/extraction';

/**
 * MSW server for component tests. The initial handlers answer `GET /board` with an empty board and
 * `GET /contacts` with an empty list: RootLayout.test.tsx and routes.test.tsx render the real board
 * page, and the menu of the app shell requests the board too. A test that cares about board or
 * contact content sets its own handler with `server.use`; `resetHandlers` brings these back after
 * each test. Autofill is `disabled`, so the create form of a test has no autofill unless the test
 * turns it on.
 */
export const server = setupServer(
  boardReturns(buildBoard()),
  contactsReturns(buildContactList()),
  availabilityDisabled(),
);
