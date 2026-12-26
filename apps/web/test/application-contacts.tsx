import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { type QueryClient } from '@tanstack/react-query';
import { Outlet } from 'react-router';
import {
  applicationKeys,
  applicationWriteKeys,
  type UpdateRecruiterContactBody,
  type Board,
  type CreateRecruiterContactBody,
  type RecruiterContact,
} from '@/entities/application';
import {
  APPLICATION_URL,
  buildApplication,
  buildContact,
  CONTACT_URL,
  CONTACTS_URL,
  historyReturns,
} from './msw/handlers/application';
import { buildBoard, buildBoardCard } from './msw/handlers/board';
import { problemResponse } from './msw/handlers/auth';
import { renderRoutes } from './render';
import { server } from './msw/server';
import { ApplicationDetailPage } from '../src/pages/application-detail/ui/ApplicationDetailPage';

export const APPLICATION_ID = '3b9d6e1a-7c2f-4d8e-9a10-5f4e3d2c1b0a';
export const DETAIL_PATH = `/applications/${APPLICATION_ID}`;
export const CONTACTS_PATH = `/api/v1/applications/${APPLICATION_ID}/contacts`;
/** The requests the server received, in order. `serveDetail` clears them, and so does `resetContactState`. */
export const requests = {
  bodies: [] as CreateRecruiterContactBody[],
  patches: [] as { id: string; body: UpdateRecruiterContactBody }[],
  deletes: [] as string[],
};
/** The contacts the server holds; a `POST` adds the contact it was sent, a `DELETE` removes it. */
let serverContacts: RecruiterContact[] = [];

/** The contacts the server holds now. */
export function currentServerContacts(): RecruiterContact[] {
  return serverContacts;
}

/** Clears what the server received and holds, so no test sees the requests of another test. */
export function resetContactState() {
  requests.bodies.length = 0;
  requests.patches.length = 0;
  requests.deletes.length = 0;
  serverContacts = [];
}

/** Replaces the contacts the server holds, as another session of the same user would. */
export function setServerContacts(contacts: RecruiterContact[]) {
  serverContacts = contacts;
}

/** A promise that the test settles, to hold a request open. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** Serves the application with its contacts; `POST` saves what it is sent, after `hold` when given. */
export function serveDetail({
  contacts = [],
  hold,
}: { contacts?: RecruiterContact[]; hold?: Promise<void> } = {}) {
  serverContacts = [...contacts];
  requests.bodies.length = 0;
  requests.patches.length = 0;
  requests.deletes.length = 0;
  server.use(
    http.get(APPLICATION_URL, () =>
      HttpResponse.json({
        ...buildApplication({
          id: APPLICATION_ID,
          company: 'Lumo Health',
          role: 'Software Engineer',
          status: 'interview',
        }),
        contacts: serverContacts,
      }),
    ),
    http.post(CONTACTS_URL, async ({ request }) => {
      const body = (await request.json()) as CreateRecruiterContactBody;
      requests.bodies.push(body);
      if (hold !== undefined) await hold;
      const contact = buildContact({
        ...body,
        createdAt: '2026-11-08T09:00:00.000Z',
      });
      serverContacts = [...serverContacts, contact];
      return HttpResponse.json(contact, { status: 201 });
    }),
    http.patch(CONTACT_URL, async ({ request, params }) => {
      const id = String(params.contactId);
      const body = (await request.json()) as UpdateRecruiterContactBody;
      requests.patches.push({ id, body });
      const current = serverContacts.find((contact) => contact.id === id);
      if (current === undefined) {
        return problemResponse(
          404,
          'resource-not-found',
          new URL(request.url).pathname,
        );
      }
      const updated = {
        ...current,
        ...body,
        updatedAt: '2026-11-08T10:00:00.000Z',
      };
      serverContacts = serverContacts.map((contact) =>
        contact.id === id ? updated : contact,
      );
      return HttpResponse.json(updated);
    }),
    http.delete(CONTACT_URL, ({ params }) => {
      const id = String(params.contactId);
      requests.deletes.push(id);
      serverContacts = serverContacts.filter((contact) => contact.id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
    historyReturns([]),
  );
}

export function renderPage(board?: ReturnType<typeof buildBoard>) {
  return renderRoutes(
    [{ path: '/applications/:id', element: <ApplicationDetailPage /> }],
    {
      initialEntries: [DETAIL_PATH],
      seed: (queryClient) => {
        if (board) queryClient.setQueryData(applicationKeys.board(), board);
      },
    },
  );
}

export function contactsCard() {
  return screen.getByRole('region', { name: /Recruiter contacts/ });
}

export function addButton() {
  return within(contactsCard()).getByRole('button', { name: 'Add contact' });
}

/** Opens the form and waits for it; the form is named "New contact". */
export async function openForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Add contact' }));
  return screen.findByRole('form', { name: 'New contact' });
}

/** The contact count of one card on the cached board. */
export function boardCardCount(
  queryClient: QueryClient,
  id: string,
): number | undefined {
  return queryClient
    .getQueryData<Board>(applicationKeys.board())
    ?.columns.flatMap((column) => column.cards)
    .find((card) => card.id === id)?.contactCount;
}

export function field(form: HTMLElement, name: string) {
  return within(form).getByRole('textbox', { name });
}

export const JANE_ID = '30000000-0000-4000-8000-0000000000a1';
export const SECOND_ID = '30000000-0000-4000-8000-0000000000a2';
export const CONTACT_PATH = `/api/v1/applications/${APPLICATION_ID}/contacts/${JANE_ID}`;

/** The saved contacts the edit tests start from: Jane with every field, and a second one with a name only. */
export function savedJane(): RecruiterContact {
  return buildContact({
    id: JANE_ID,
    name: 'Jane Recruiter',
    email: 'jane@example.com',
    phone: '+358 40 123',
    profileUrl: 'https://www.linkedin.com/in/jane',
    note: 'Prefers mornings.',
    createdAt: '2026-11-07T10:00:00.000Z',
  });
}

export function savedSecond(): RecruiterContact {
  return buildContact({
    id: SECOND_ID,
    name: 'Sam Scout',
    email: null,
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-07T11:00:00.000Z',
  });
}

/** Opens the edit form of a contact by its row button, and returns the form. */
export async function openEdit(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }));
  return screen.findByRole('form', { name: 'Edit contact' });
}

export const LEE_ID = '30000000-0000-4000-8000-0000000000a3';

export function savedLee(): RecruiterContact {
  return buildContact({
    id: LEE_ID,
    name: 'Lee Talent',
    email: null,
    phone: null,
    profileUrl: null,
    note: null,
    createdAt: '2026-11-07T12:00:00.000Z',
  });
}

/** Opens the delete confirmation of a contact by its row button, and returns the dialog. */
export async function openDelete(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(
    await screen.findByRole('button', { name: `Delete ${name}` }),
  );
  return screen.findByRole('dialog', { name: 'Delete this contact?' });
}

/** The board with one application card, whose contact count is `count`. */
export function boardWithCount(count: number) {
  return buildBoard({
    applied: [buildBoardCard({ id: APPLICATION_ID, contactCount: count })],
  });
}

/** The names of the contact rows of the card, in their order on the screen. */
export function rowNames(): string[] {
  const names = ['Jane Recruiter', 'Sam Scout', 'Lee Talent', 'New Person'];
  return within(contactsCard())
    .queryAllByRole('listitem')
    .map(
      (item) => names.find((name) => item.textContent?.includes(name)) ?? '?',
    );
}

/** How many contact writes the cache has started, adds, edits and deletes alike. */
export function contactWrites(queryClient: QueryClient): number {
  return queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.contact }).length;
}

/** The signed-in layout: its `main` is where the focus goes when the page is replaced. */
export function ShellWithMain() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Outlet />
    </main>
  );
}
