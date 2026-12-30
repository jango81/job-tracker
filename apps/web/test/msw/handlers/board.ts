import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '../../../src/entities/application/config/application-status';
import { type RequestObserver, unavailableResponse } from './auth';

/**
 * Board handlers and fixtures for MSW. Every response matches `apps/api/src/board/dto` (see
 * `board-response.dto.ts`), so a fixture fails the same zod schema as a real response would.
 *
 * `instance` is the request path without the query, as the API sends it (`/api/v1/...`).
 */

export const BOARD_URL = '/api/v1/board';
export const MOVE_URL = '/api/v1/applications/:id/move';

export interface BoardCardFixture {
  id: string;
  company: string;
  role: string;
  nextStepAt: string | null;
  nextStepLabel: string | null;
  contactCount: number;
  logoUrl: string | null;
}

export interface BoardFixture {
  columns: Array<{ status: ApplicationStatus; cards: BoardCardFixture[] }>;
}

/** Card ids must be valid UUIDs; a counter keeps them unique within one test file. */
let nextCardNumber = 1;

export function buildBoardCard(
  overrides: Partial<BoardCardFixture> = {},
): BoardCardFixture {
  const number = nextCardNumber;
  nextCardNumber += 1;
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    company: 'Acme Corp',
    role: 'Backend Developer',
    nextStepAt: null,
    nextStepLabel: null,
    contactCount: 0,
    logoUrl: null,
    ...overrides,
  };
}

/**
 * A board with one column per status in column order, as the API always sends it. A status
 * without cards in `cardsByStatus` gets an empty column.
 */
export function buildBoard(
  cardsByStatus: Partial<Record<ApplicationStatus, BoardCardFixture[]>> = {},
): BoardFixture {
  return {
    columns: APPLICATION_STATUSES.map((status) => ({
      status,
      cards: cardsByStatus[status] ?? [],
    })),
  };
}

/** Answers `GET /board` with the given board. */
export function boardReturns(
  board: BoardFixture,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(BOARD_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(board);
  });
}

/**
 * Answers `PATCH /applications/:id/move` with success. The body is empty, unlike the API's
 * application, because the client does not read it.
 */
export function moveSucceeds(onRequest?: RequestObserver): HttpHandler {
  return http.patch(MOVE_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({});
  });
}

/** Answers `PATCH /applications/:id/move` as the API does while it cannot serve the request. */
export function moveFails(onRequest?: RequestObserver): HttpHandler {
  return http.patch(MOVE_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}
