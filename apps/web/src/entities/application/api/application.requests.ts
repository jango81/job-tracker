import { api, parseResponse } from '@/shared/api';
import type { ApplicationStatus } from '../config/application-status';
import {
  applicationHistorySchema,
  type ApplicationHistory,
} from './application-history.schema';
import {
  applicationDetailSchema,
  applicationSchema,
  type Application,
  type ApplicationDetail,
} from './application.schema';
import { boardSchema, type Board } from './board.schema';

/**
 * The fields of a create or an update body (`CreateApplicationDto` and `UpdateApplicationDto`).
 * Optional fields are `null` when empty; the API trims them and rejects blank required text.
 */
export interface ApplicationFields {
  company: string;
  role: string;
  vacancyUrl: string | null;
  nextStepAt: string | null;
  nextStepLabel: string | null;
  notes: string | null;
}

/**
 * `POST` body. The API defaults `status` to `wishlist`, so the client always sends it. `logoKey` is
 * sent only when there is a logo: an older API rejects a field it does not know.
 */
export interface CreateApplicationBody extends ApplicationFields {
  status: ApplicationStatus;
  logoKey?: string;
}

/**
 * `PATCH` body. It has no `status`: the API never changes the stage on update (`move` does). Every
 * field is optional: an omitted field stays as it is, and `null` clears an optional one. The logo
 * can only be removed: the API accepts no key here. So `logoKey` is not one of `ApplicationFields`,
 * which both bodies share with a value of their own.
 */
export type UpdateApplicationBody = Partial<ApplicationFields> & {
  logoKey?: null;
};

/** The whole board of the signed-in user, or a `ContractError` / `ProblemDetailsError`. */
export async function fetchBoard(signal?: AbortSignal): Promise<Board> {
  const res = await api.get('/board', { signal });
  return parseResponse(boardSchema, res.data, 'GET /board');
}

/** One application with its fields and contacts, or `ProblemDetailsError` (`application-not-found`) or a `ContractError`. */
export async function fetchApplication(
  id: string,
  signal?: AbortSignal,
): Promise<ApplicationDetail> {
  const res = await api.get(`/applications/${encodeURIComponent(id)}`, {
    signal,
  });
  return parseResponse(
    applicationDetailSchema,
    res.data,
    'GET /applications/:id',
  );
}

/** The status history of one application, oldest first, or `ProblemDetailsError` or a `ContractError`. */
export async function fetchApplicationHistory(
  id: string,
  signal?: AbortSignal,
): Promise<ApplicationHistory> {
  const res = await api.get(`/applications/${encodeURIComponent(id)}/history`, {
    signal,
  });
  return parseResponse(
    applicationHistorySchema,
    res.data,
    'GET /applications/:id/history',
  );
}

/** Creates an application in the stage given in the body; the answer is the new application. */
export async function createApplication(
  body: CreateApplicationBody,
): Promise<Application> {
  const res = await api.post('/applications', body);
  return parseResponse(applicationSchema, res.data, 'POST /applications');
}

/** Updates the fields of an application; the stage does not change here. */
export async function updateApplication(
  id: string,
  body: UpdateApplicationBody,
): Promise<Application> {
  const res = await api.patch(`/applications/${encodeURIComponent(id)}`, body);
  return parseResponse(applicationSchema, res.data, 'PATCH /applications/:id');
}

/**
 * Deletes an application with its notes, contacts and status history. The answer has no body; a
 * `ProblemDetailsError` (`application-not-found`, or another problem) or a network failure rejects.
 */
export async function deleteApplication(id: string): Promise<void> {
  await api.delete(`/applications/${encodeURIComponent(id)}`);
}
