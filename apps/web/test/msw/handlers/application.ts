import { http, HttpResponse, type HttpHandler } from 'msw';
import type { StatusChange } from '../../../src/entities/application/api/application-history.schema';
import type { Application } from '../../../src/entities/application/api/application.schema';
import type { RecruiterContact } from '../../../src/entities/application/api/recruiter-contact.schema';
import type { FieldProblem } from '../../../src/shared/api';
import {
  problemResponse,
  type RequestObserver,
  unavailableResponse,
} from './auth';

/**
 * Application handlers and fixtures for MSW. Every response matches
 * `apps/api/src/applications/dto/application-response.dto.ts`, so a fixture fails the same zod
 * schema as a real response would.
 *
 * `instance` is the request path without the query, as the API sends it (`/api/v1/...`).
 */

export const APPLICATIONS_URL = '/api/v1/applications';
export const APPLICATION_URL = '/api/v1/applications/:id';
export const APPLICATION_HISTORY_URL = '/api/v1/applications/:id/history';
export const CONTACTS_URL = '/api/v1/applications/:id/contacts';
export const CONTACT_URL = '/api/v1/applications/:id/contacts/:contactId';

let nextApplicationNumber = 1;
let nextChangeNumber = 1;
let nextContactNumber = 1;

/** A saved application; ids are valid UUIDs, unique within one test file. */
export function buildApplication(
  overrides: Partial<Application> = {},
): Application {
  const number = nextApplicationNumber;
  nextApplicationNumber += 1;
  return {
    id: `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    company: 'Acme Corp',
    role: 'Backend Developer',
    vacancyUrl: null,
    status: 'applied',
    position: 0,
    nextStepAt: null,
    nextStepLabel: null,
    notes: null,
    logoKey: null,
    createdAt: '2026-11-07T10:15:30.000Z',
    updatedAt: '2026-11-07T10:15:30.000Z',
    ...overrides,
  };
}

/** A recruiter contact; ids are valid UUIDs, unique within one test file. */
export function buildContact(
  overrides: Partial<RecruiterContact> = {},
): RecruiterContact {
  const number = nextContactNumber;
  nextContactNumber += 1;
  return {
    id: `30000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    name: 'Jane Recruiter',
    email: 'jane.recruiter@example.com',
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-07T10:15:30.000Z',
    updatedAt: '2026-11-07T10:15:30.000Z',
    ...overrides,
  };
}

/** A status change of an application; ids are valid UUIDs, unique within one test file. */
export function buildStatusChange(
  overrides: Partial<StatusChange> = {},
): StatusChange {
  const number = nextChangeNumber;
  nextChangeNumber += 1;
  return {
    id: `20000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    fromStatus: null,
    toStatus: 'applied',
    changedAt: '2026-11-07T10:15:30.000Z',
    ...overrides,
  };
}

/** Answers `POST /applications` with 201 and the given application. */
export function createSucceeds(
  application: Application = buildApplication(),
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(APPLICATIONS_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(application, { status: 201 });
  });
}

/** Answers `POST /applications` as the API does while it cannot serve the request. */
export function createFails(onRequest?: RequestObserver): HttpHandler {
  return http.post(APPLICATIONS_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}

/**
 * Answers `GET /applications/:id` with the given application, in the detail shape. The contacts
 * default to none.
 */
export function applicationReturns(
  application: Application & { contacts?: RecruiterContact[] },
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({
      ...application,
      contacts: application.contacts ?? [],
    });
  });
}

/** Answers `GET /applications/:id` with the API's `application-not-found`. */
export function applicationNotFound(onRequest?: RequestObserver): HttpHandler {
  return http.get(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(
      404,
      'application-not-found',
      new URL(request.url).pathname,
    );
  });
}

/** Answers `GET /applications/:id` as the API does while it cannot serve the request. */
export function applicationFails(onRequest?: RequestObserver): HttpHandler {
  return http.get(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}

/** Answers `PATCH /applications/:id` with the given application. */
export function updateSucceeds(
  application: Application,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.patch(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(application);
  });
}

/** Answers `PATCH /applications/:id` as the API does while it cannot serve the request. */
export function updateFails(onRequest?: RequestObserver): HttpHandler {
  return http.patch(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}

/** Answers `POST /applications` with the API's `validation-error` and the given field problems. */
export function createRejectedWith(
  errors: FieldProblem[],
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(APPLICATIONS_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(
      400,
      'validation-error',
      new URL(request.url).pathname,
      {
        errors,
      },
    );
  });
}

/** Answers `PATCH /applications/:id` with the API's `validation-error` and the given field problems. */
export function updateRejectedWith(
  errors: FieldProblem[],
  onRequest?: RequestObserver,
): HttpHandler {
  return http.patch(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(
      400,
      'validation-error',
      new URL(request.url).pathname,
      {
        errors,
      },
    );
  });
}

/** Answers `PATCH /applications/:id` with the API's `application-not-found`. */
export function updateNotFound(onRequest?: RequestObserver): HttpHandler {
  return http.patch(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(
      404,
      'application-not-found',
      new URL(request.url).pathname,
    );
  });
}

/** Answers `GET /applications/:id/history` with the given status changes, oldest first. */
export function historyReturns(
  items: StatusChange[],
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(APPLICATION_HISTORY_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({ items });
  });
}

/** Answers `GET /applications/:id/history` as the API does while it cannot serve the request. */
export function historyFails(onRequest?: RequestObserver): HttpHandler {
  return http.get(APPLICATION_HISTORY_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}

/** Answers `DELETE /applications/:id` with 204, as the API does. */
export function deleteSucceeds(onRequest?: RequestObserver): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return new HttpResponse(null, { status: 204 });
  });
}

/** Answers `DELETE /applications/:id` as the API does while it cannot serve the request. */
export function deleteFails(onRequest?: RequestObserver): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return unavailableResponse(new URL(request.url).pathname);
  });
}

/** Answers `DELETE /applications/:id` with the API's `application-not-found`. */
export function deleteNotFound(onRequest?: RequestObserver): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(
      404,
      'application-not-found',
      new URL(request.url).pathname,
    );
  });
}

/** Answers `DELETE /applications/:id` with the API's `rate-limited`, with a wait of one minute. */
export function deleteRateLimited(onRequest?: RequestObserver): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(429, 'rate-limited', new URL(request.url).pathname, {
      retryAfterSeconds: 60,
    });
  });
}

/** Fails `DELETE /applications/:id` at the network level: no answer at all. */
export function deleteUnreachable(onRequest?: RequestObserver): HttpHandler {
  return http.delete(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.error();
  });
}

/** Fails `PATCH /applications/:id` at the network level: no answer at all. */
export function updateUnreachable(onRequest?: RequestObserver): HttpHandler {
  return http.patch(APPLICATION_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.error();
  });
}

/** Answers `POST /applications/:id/contacts` with 201 and the given contact. */
export function createContactSucceeds(
  contact: RecruiterContact = buildContact(),
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(CONTACTS_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(contact, { status: 201 });
  });
}

/** Answers `PATCH /applications/:id/contacts/:contactId` with the given contact. */
export function updateContactSucceeds(
  contact: RecruiterContact = buildContact(),
  onRequest?: RequestObserver,
): HttpHandler {
  return http.patch(CONTACT_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(contact);
  });
}

/** Answers `DELETE /applications/:id/contacts/:contactId` with 204, as the API does. */
export function deleteContactSucceeds(
  onRequest?: RequestObserver,
): HttpHandler {
  return http.delete(CONTACT_URL, async ({ request }) => {
    await onRequest?.(request);
    return new HttpResponse(null, { status: 204 });
  });
}
