import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applicationKeys, type Application } from '@/entities/application';
import { logger } from '@/shared/lib';
import {
  APPLICATION_URL,
  buildApplication,
  historyReturns,
  updateFails,
  updateNotFound,
} from '../../../../test/msw/handlers/application';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '3b9d6e1a-7c2f-4d8e-9a10-5f4e3d2c1b0a';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;
const LABEL = 'Technical interview';
const NEXT_STEP_AT = new Date(2026, 10, 11, 14, 0).toISOString();
const OLD_NOTES = 'Met the recruiter.';
const MAX_NOTES = 10000;

/** The application as the server holds it: a successful `PATCH` changes it, and the reads answer from it. */
let serverApp: Application;
/** The bodies of the `PATCH` requests, in order. */
let bodies: unknown[];

/**
 * Serves the application the page loads, and records the bodies of its `PATCH` requests. A `PATCH`
 * waits for `hold` when one is given.
 */
function serveApplication({
  notes = OLD_NOTES,
  hold,
}: { notes?: string | null; hold?: Promise<void> } = {}) {
  bodies = [];
  serverApp = buildApplication({
    id: APPLICATION_ID,
    company: 'Lumo Health',
    role: 'Software Engineer',
    status: 'interview',
    nextStepAt: NEXT_STEP_AT,
    nextStepLabel: LABEL,
    notes,
  });
  server.use(
    http.get(APPLICATION_URL, () =>
      HttpResponse.json({ ...serverApp, contacts: [] }),
    ),
    http.patch(APPLICATION_URL, async ({ request }) => {
      const body = (await request.json()) as Partial<Application>;
      bodies.push(body);
      if (hold !== undefined) await hold;
      serverApp = { ...serverApp, ...body };
      return HttpResponse.json(serverApp);
    }),
    historyReturns([]),
  );
}

function renderPage() {
  return renderRoutes(
    [{ path: '/applications/:id', element: <ApplicationDetailPage /> }],
    { initialEntries: [DETAIL_PATH] },
  );
}

function notesSection() {
  return screen.getByRole('region', { name: 'Notes' });
}

function editor() {
  return within(notesSection()).getByRole('textbox', { name: 'Notes' });
}

/** Opens the editor with the card's open button, whatever its text is. */
async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  const open = within(notesSection()).getByRole('button', {
    name: /^(Add|Edit) notes$/,
  });
  await user.click(open);
  return editor();
}

function saveButton() {
  return within(notesSection()).getByRole('button', { name: 'Save notes' });
}

/**
 * The Retry button of the failure toast, once it can be clicked: Radix lets the pointer through the
 * toast region only after a later commit.
 */
async function findRetry() {
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: /Notifications/ }),
    ).not.toHaveStyle({ pointerEvents: 'none' }),
  );
  return retry;
}

describe('the notes card on the application detail page', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  it('saves the notes as typed, and shows them before the server answers', async () => {
    const user = userEvent.setup();
    let release = () => {};
    serveApplication({
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.clear(textbox);
    await user.type(textbox, '  Ask about the team\n\n');
    await user.click(saveButton());

    expect(
      within(notesSection()).getByText(/Ask about the team/),
    ).toBeInTheDocument();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ notes: '  Ask about the team\n\n' });

    release();
    await waitFor(() =>
      expect(serverApp.notes).toBe('  Ask about the team\n\n'),
    );
  });

  it('saves with Ctrl + Enter and with Cmd (Meta) + Enter', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const first = await openEditor(user);
    await user.clear(first);
    await user.type(first, 'First');
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ notes: 'First' });

    const second = await openEditor(user);
    await user.clear(second);
    await user.type(second, 'Second');
    await user.keyboard('{Meta>}{Enter}{/Meta}');
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toStrictEqual({ notes: 'Second' });
  });

  it('adds a line break on Enter and does not save', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, 'Line one');
    await user.keyboard('{Enter}');
    await user.type(textbox, 'Line two');

    expect(textbox).toHaveValue(`${OLD_NOTES}Line one\nLine two`);
    expect(textbox).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it('cancels on Escape with no request, and the saved notes stay', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' changed');
    await user.keyboard('{Escape}');

    expect(bodies).toHaveLength(0);
    expect(within(notesSection()).getByText(OLD_NOTES)).toBeInTheDocument();
    expect(
      within(notesSection()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();
  });

  it('sends nothing for an unchanged save, and announces nothing', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    await openEditor(user);
    await user.click(saveButton());

    expect(bodies).toHaveLength(0);
    expect(within(notesSection()).getByRole('status')).toHaveTextContent('');
    expect(
      within(notesSection()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();
  });

  it('sends null for a blank save, shows No notes yet. and announces the clearing', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.clear(textbox);
    await user.type(textbox, '   ');
    await user.click(saveButton());

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ notes: null });
    expect(
      within(notesSection()).getByText('No notes yet.'),
    ).toBeInTheDocument();
    expect(within(notesSection()).getByRole('status')).toHaveTextContent(
      'Notes cleared.',
    );
  });

  it('announces Notes saved. after a save', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' Plus');
    await user.click(saveButton());

    expect(within(notesSection()).getByRole('status')).toHaveTextContent(
      'Notes saved.',
    );
    await waitFor(() => expect(serverApp.notes).toBe(`${OLD_NOTES} Plus`));
  });

  it('sends nothing over the limit, keeps the focus in the textarea and shows the message', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.clear(textbox);
    await user.click(textbox);
    await user.paste('a'.repeat(MAX_NOTES + 1));
    await user.click(saveButton());

    expect(
      within(notesSection()).getByText(
        'Notes must be at most 10000 characters.',
      ),
    ).toBeInTheDocument();
    expect(editor()).toHaveFocus();
    expect(editor()).toHaveValue('a'.repeat(MAX_NOTES + 1));
    expect(bodies).toHaveLength(0);
  });

  it('puts the old notes back when the save fails, and Retry sends the same notes again', async () => {
    const user = userEvent.setup();
    serveApplication();
    let patches = 0;
    server.use(
      http.patch(APPLICATION_URL, async ({ request }) => {
        patches += 1;
        bodies.push(await request.json());
        if (patches === 1) {
          return unavailableResponse(new URL(request.url).pathname);
        }
        serverApp = { ...serverApp, notes: 'Replacement' };
        return HttpResponse.json(serverApp);
      }),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.clear(textbox);
    await user.type(textbox, 'Replacement');
    await user.click(saveButton());

    expect(
      await screen.findByText("Couldn't save the notes."),
    ).toBeInTheDocument();
    expect(within(notesSection()).getByText(OLD_NOTES)).toBeInTheDocument();
    expect(
      within(notesSection()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();

    await user.click(await findRetry());

    await waitFor(() => expect(serverApp.notes).toBe('Replacement'));
    expect(bodies).toStrictEqual([
      { notes: 'Replacement' },
      { notes: 'Replacement' },
    ]);
    expect(
      await within(notesSection()).findByText('Replacement'),
    ).toBeInTheDocument();
  });

  it('says the application no longer exists when the save finds it gone, without Retry', async () => {
    const user = userEvent.setup();
    serveApplication();
    server.use(updateNotFound());
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' gone');
    await user.click(saveButton());

    expect(
      await screen.findByText('This application no longer exists.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('sends one request for a repeated Ctrl + Enter', async () => {
    const user = userEvent.setup({ delay: null });
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' again');
    await user.keyboard(
      '{Control>}{Enter}{/Control}{Control>}{Enter}{/Control}',
    );

    await waitFor(() => expect(serverApp.notes).toBe(`${OLD_NOTES} again`));
    expect(bodies).toHaveLength(1);
  });

  it('keeps the typed draft when the application reloads under the open editor', async () => {
    const user = userEvent.setup();
    serveApplication();
    const { queryClient } = renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' my draft');
    serverApp = { ...serverApp, notes: 'Changed on another device' };
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      }),
    );

    expect(editor()).toHaveValue(`${OLD_NOTES} my draft`);
    expect(editor()).toHaveFocus();
  });

  it('keeps the typed draft when a save of another field fails under the open editor', async () => {
    const user = userEvent.setup();
    serveApplication();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    const textbox = await openEditor(user);
    await user.type(textbox, ' my draft');
    server.use(updateFails());
    // Mark done is in the next step card, outside the notes editor; its failed save rolls back only the next step.
    await user.click(
      within(screen.getByRole('region', { name: 'Next step' })).getByRole(
        'button',
        { name: 'Mark done' },
      ),
    );

    expect(
      await screen.findByText("Couldn't save the next step."),
    ).toBeInTheDocument();
    expect(editor()).toHaveValue(`${OLD_NOTES} my draft`);
  });

  it('shows the notes as plain text, so markup is shown literally', async () => {
    const markup = '<b>x</b> and <a href="javascript:alert(1)">link</a>';
    serveApplication({ notes: markup });
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });

    expect(within(notesSection()).getByText(markup)).toBeInTheDocument();
    expect(notesSection().querySelector('b, a')).toBeNull();
  });
});
