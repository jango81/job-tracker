import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applicationKeys, type Application } from '@/entities/application';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import { logger } from '@/shared/lib';
import {
  APPLICATION_URL,
  buildApplication,
  buildStatusChange,
  applicationNotFound,
  historyReturns,
  updateFails,
} from '../../../../test/msw/handlers/application';
import { stubBadInput } from '../../../../test/bad-input';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;
const LABEL = 'Technical interview';
// The next step is in the future relative to the fixed time of the test, so it is not overdue.
const NEXT_STEP_AT = new Date(2026, 10, 11, 14, 0).toISOString();

/** The application as the server holds it: a `PATCH` changes it, and the reads answer from it. */
let serverApp: Application;
/** The bodies of the `PATCH` requests, in order. */
let bodies: unknown[];

/** Serves the application the page loads, and records the bodies of its `PATCH` requests. */
function serveApplication() {
  bodies = [];
  serverApp = buildApplication({
    id: APPLICATION_ID,
    company: 'Lumo Health',
    role: 'Software Engineer',
    status: 'interview',
    nextStepAt: NEXT_STEP_AT,
    nextStepLabel: LABEL,
  });
  server.use(
    http.get(APPLICATION_URL, () =>
      HttpResponse.json({ ...serverApp, contacts: [] }),
    ),
    http.patch(APPLICATION_URL, async ({ request }) => {
      const body = await request.json();
      bodies.push(body);
      serverApp = { ...serverApp, ...(body as Partial<Application>) };
      return HttpResponse.json(serverApp);
    }),
    historyReturns([
      buildStatusChange({
        toStatus: 'applied',
        changedAt: '2026-10-21T10:00:00.000Z',
      }),
    ]),
  );
}

function nextStepCard() {
  return screen.getByRole('region', { name: 'Next step' });
}

function renderPage() {
  return renderRoutes(
    [{ path: '/applications/:id', element: <ApplicationDetailPage /> }],
    { initialEntries: [DETAIL_PATH] },
  );
}

describe('the next step card on the application detail page', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    serveApplication();
  });

  it('shows the next step, and Mark done clears it at once, keeps the focus and announces it', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    const card = nextStepCard();
    expect(within(card).getByText(LABEL)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Mark done' }));

    expect(within(card).getByText('No next step')).toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: 'Add next step' }),
    ).toHaveFocus();
    expect(within(card).getByRole('status')).toHaveTextContent(
      'Next step marked done.',
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ nextStepAt: null, nextStepLabel: null });
    await waitFor(() => expect(serverApp.nextStepLabel).toBeNull());
    expect(within(card).getByText('No next step')).toBeInTheDocument();
  });

  it('puts the next step back and shows the failure when the save fails', async () => {
    const user = userEvent.setup();
    server.use(updateFails());
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    const card = nextStepCard();

    await user.click(within(card).getByRole('button', { name: 'Mark done' }));

    expect(
      await screen.findByText("Couldn't save the next step."),
    ).toBeInTheDocument();
    expect(within(card).getByText(LABEL)).toBeInTheDocument();
    expect(
      within(card).getByText('Wednesday, Nov 11 · 14:00'),
    ).toBeInTheDocument();
  });
});

/** The dialog of the card, once it is open. */
function dialog() {
  return screen.getByRole('dialog');
}

/** Wednesday 2026-11-11 at 14:00 is the saved next step; the reference day is Tuesday 2026-11-10. */
const FOURTEEN_NOV_12 = new Date(2026, 10, 12, 14, 0).toISOString();

/**
 * The Retry button of the failure toast, once it can be clicked (see the move hook tests): Radix lets
 * the pointer through the toast region only after a later commit.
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

/** The message of a time that the clocks skip on its date (the dialog's own text). */
const SKIPPED_TIME_MESSAGE =
  'That time does not exist on this date, because the clocks change. Choose another time.';

describe('the next step dialog on the application detail page', () => {
  beforeEach(() => {
    // Fixed reference day: Tuesday 2026-11-10 at 15:00, so the quick picks are known.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 10, 15, 0));
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    serveApplication();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reschedules with only nextStepAt, and shows the new date in the card before the answer', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);

    await user.clear(date);
    await user.type(date, '2026-11-12');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      within(nextStepCard()).getByText('Thursday, Nov 12 · 14:00'),
    ).toBeInTheDocument();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({ nextStepAt: FOURTEEN_NOV_12 });
  });

  it('keeps the typed time when a quick pick changes the date', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '09:30');

    await user.click(
      within(dialog()).getByRole('button', { name: 'Next Mon, Nov 16' }),
    );
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 16, 9, 30).toISOString(),
    });
  });

  it('sends a date without a time as local midnight', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');
    await user.clear(within(dialog()).getByLabelText(/^Time/));

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 12).toISOString(),
    });
  });

  it('asks for a date, keeps the dialog open and sends nothing when the date is empty', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(
      await within(dialog()).findByText('Choose a date.'),
    ).toBeInTheDocument();
    expect(date).toHaveFocus();
    expect(bodies).toStrictEqual([]);
  });

  it('rejects a half-typed date with the usual message and sends nothing', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    stubBadInput(date, true);

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(
      await within(dialog()).findByText('Enter a full, valid date.'),
    ).toBeInTheDocument();
    expect(bodies).toStrictEqual([]);
  });

  it('closes without a request when the values are unchanged', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bodies).toStrictEqual([]);
  });

  it('adds a next step with its label, and sends a blank label as null', async () => {
    serverApp = { ...serverApp, nextStepAt: null, nextStepLabel: null };
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Add next step' }));
    const dialogOpen = dialog();
    await user.type(within(dialogOpen).getByLabelText('Next step'), '   ');
    const date = within(dialogOpen).getByLabelText(/^Date/);
    await user.type(date, '2026-11-12');
    await user.type(within(dialogOpen).getByLabelText(/^Time/), '10:00');

    await user.click(
      within(dialogOpen).getByRole('button', { name: 'Save next step' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 12, 10, 0).toISOString(),
      nextStepLabel: null,
    });
    expect(within(nextStepCard()).getByRole('status')).toHaveTextContent(
      'Next step added.',
    );
  });

  it('sets the date of a label only next step and keeps the label', async () => {
    serverApp = { ...serverApp, nextStepAt: null };
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Set date' }));
    await user.type(within(dialog()).getByLabelText(/^Date/), '2026-11-12');

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save date' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 12).toISOString(),
    });
    expect(within(nextStepCard()).getByText(LABEL)).toBeInTheDocument();
  });

  it('puts the date back and offers Retry when the save fails, and Retry sends it again', async () => {
    const user = userEvent.setup();
    server.use(
      updateFails(async (request) => {
        bodies.push(await request.json());
      }),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    const retry = await findRetry();
    expect(
      within(nextStepCard()).getByText('Wednesday, Nov 11 · 14:00'),
    ).toBeInTheDocument();
    server.use(
      http.patch(APPLICATION_URL, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(serverApp);
      }),
    );
    await user.click(retry);

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toStrictEqual({ nextStepAt: FOURTEEN_NOV_12 });
  });

  it('keeps the focus on the open button after a save, a cancel and a failed save', async () => {
    const user = userEvent.setup();
    server.use(updateFails());
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    const open = screen.getByRole('button', { name: 'Reschedule' });

    await user.click(open);
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(open).toHaveFocus();

    await user.click(open);
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    await user.click(open);
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    await findRetry();
    expect(open).toHaveFocus();
  });

  it('does not bring back an edit that was abandoned', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    await user.clear(within(dialog()).getByLabelText(/^Date/));
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(within(dialog()).getByLabelText(/^Date/)).toHaveValue('2026-11-11');
  });

  it('sends one request for a double submit in the same task', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');
    const form = document.getElementById('next-step-form') as HTMLFormElement;

    act(() => {
      form.requestSubmit();
      form.requestSubmit();
    });

    await waitFor(() => expect(bodies).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(bodies).toHaveLength(1);
  });

  it('keeps a label that a failed save brought back behind the open Add dialog', async () => {
    const user = userEvent.setup();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    server.use(
      http.patch(APPLICATION_URL, async ({ request }) => {
        calls += 1;
        bodies.push(await request.json());
        if (calls === 1) {
          await held;
          return unavailableResponse(new URL(request.url).pathname);
        }
        serverApp = {
          ...serverApp,
          ...(bodies[calls - 1] as Partial<Application>),
        };
        return HttpResponse.json(serverApp);
      }),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(
      within(nextStepCard()).getByRole('button', { name: 'Mark done' }),
    );
    await user.click(screen.getByRole('button', { name: 'Add next step' }));

    release();
    await waitFor(() =>
      expect(screen.getByText(LABEL, { selector: 'p' })).toBeInTheDocument(),
    );
    await user.type(within(dialog()).getByLabelText(/^Date/), '2026-11-12');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save next step' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 12).toISOString(),
    });
  });

  it('puts the focus on the page content when the application turns not found under the open dialog', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderRoutes(
      [
        {
          path: '/applications/:id',
          element: (
            <main id="main-content" tabIndex={-1}>
              <ApplicationDetailPage />
            </main>
          ),
        },
      ],
      { initialEntries: [DETAIL_PATH] },
    );
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    server.use(applicationNotFound());
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: applicationKeys.detail(APPLICATION_ID),
      }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Next step' }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(document.getElementById('main-content')).toHaveFocus(),
    );
  });

  it('does not send a date that is unchanged when the stored time has seconds', async () => {
    const user = userEvent.setup();
    serverApp = {
      ...serverApp,
      nextStepAt: new Date(2026, 10, 11, 14, 0, 45).toISOString(),
    };
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bodies).toStrictEqual([]);
  });

  it('says a time that does not exist on the date, and lets Save send a corrected time', async () => {
    const user = userEvent.setup();
    // In America/Nuuk the clocks skip from 23:00 to midnight on 2027-03-27, so 23:30 does not exist.
    vi.stubEnv('TZ', 'America/Nuuk');
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2027-03-27');
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '23:30');

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(
      await within(dialog()).findByText(
        'That time does not exist on this date, because the clocks change. Choose another time.',
      ),
    ).toBeInTheDocument();
    expect(bodies).toStrictEqual([]);

    await user.clear(time);
    await user.type(time, '12:00');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2027, 2, 27, 12, 0).toISOString(),
    });
  });

  it('names the time as optional and the date as required, without a visible asterisk', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(
      within(dialog()).getByLabelText('Time (optional)'),
    ).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/^Date/)).toBeRequired();
    expect(within(dialog()).queryByText('*')).not.toBeInTheDocument();
  });

  it('describes the dialog by the label and the company', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(dialog()).toHaveAccessibleDescription(`${LABEL} · Lumo Health`);
  });

  it('describes the add dialog by the company alone when there is no label', async () => {
    serverApp = { ...serverApp, nextStepAt: null, nextStepLabel: null };
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Add next step' }));

    expect(dialog()).toHaveAccessibleDescription('Lumo Health');
  });

  it('shows the current date in the short form, with the short weekday', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(
      within(dialog()).getByText('Wed, Nov 11 · 14:00', { selector: 'span' }),
    ).toBeInTheDocument();
  });

  it('shows the chosen date and time in the summary when the dialog opens', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(
      within(dialog()).getByText('Wed, Nov 11 · 14:00', { selector: 'strong' }),
    ).toBeInTheDocument();
  });

  it('hides the new time while the date is empty', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    await user.clear(within(dialog()).getByLabelText(/^Date/));

    expect(
      within(dialog()).queryByText('Wed, Nov 11 · 14:00', {
        selector: 'strong',
      }),
    ).not.toBeInTheDocument();
  });

  it('shows the new date with the same time as the date is typed', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);

    await user.clear(date);
    await user.type(date, '2026-11-12');

    expect(
      within(dialog()).getByText('Thu, Nov 12 · 14:00', { selector: 'strong' }),
    ).toBeInTheDocument();
  });

  it('shows the date alone once the time is cleared', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');

    await user.clear(within(dialog()).getByLabelText(/^Time/));

    expect(
      within(dialog()).getByText('Thu, Nov 12', { selector: 'strong' }),
    ).toBeInTheDocument();
  });

  it('hides the new time while the clocks skip the typed time, and shows it once a time exists', async () => {
    const user = userEvent.setup();
    // In America/Nuuk the clocks skip from 23:00 to midnight on 2027-03-27, so 23:30 does not exist.
    vi.stubEnv('TZ', 'America/Nuuk');
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2027-03-27');
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '23:30');

    expect(
      within(dialog()).queryByText(/Mar 27, 2027/, { selector: 'strong' }),
    ).not.toBeInTheDocument();

    await user.clear(time);
    await user.type(time, '12:00');

    expect(
      within(dialog()).getByText('Sat, Mar 27, 2027 · 12:00', {
        selector: 'strong',
      }),
    ).toBeInTheDocument();
  });

  it('hides the new time while the time is half typed, and shows it again once complete', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const time = within(dialog()).getByLabelText(/^Time/);
    // A half-typed native time reports an empty value and badInput, so the box has no time to show.
    stubBadInput(time, true);

    await user.clear(time);

    expect(
      within(dialog()).queryByText('Wed, Nov 11', { selector: 'strong' }),
    ).not.toBeInTheDocument();
    stubBadInput(time, false);
    await user.type(time, '12:00');
    expect(
      within(dialog()).getByText('Wed, Nov 11 · 12:00', { selector: 'strong' }),
    ).toBeInTheDocument();
  });

  it('says a time that the clocks skip on the same day, and sends nothing', async () => {
    const user = userEvent.setup();
    // In America/New_York the clocks jump from 02:00 to 03:00 on 2027-03-14, so 02:30 does not exist.
    vi.stubEnv('TZ', 'America/New_York');
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2027-03-14');
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '02:30');

    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );

    expect(
      await within(dialog()).findByText(SKIPPED_TIME_MESSAGE),
    ).toBeInTheDocument();
    expect(bodies).toStrictEqual([]);
  });

  it('clears the skipped-time message when a typed date changes the day', async () => {
    const user = userEvent.setup();
    vi.stubEnv('TZ', 'America/New_York');
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2027-03-14');
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '02:30');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    await within(dialog()).findByText(SKIPPED_TIME_MESSAGE);

    await user.clear(date);
    await user.type(date, '2026-11-12');

    expect(
      within(dialog()).queryByText(SKIPPED_TIME_MESSAGE),
    ).not.toBeInTheDocument();
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toStrictEqual({
      nextStepAt: new Date(2026, 10, 12, 2, 30).toISOString(),
    });
  });

  it('clears the skipped-time message when a quick pick changes the day', async () => {
    const user = userEvent.setup();
    vi.stubEnv('TZ', 'America/New_York');
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2027-03-14');
    const time = within(dialog()).getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, '02:30');
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    await within(dialog()).findByText(SKIPPED_TIME_MESSAGE);

    await user.click(
      within(dialog()).getByRole('button', { name: 'Tomorrow' }),
    );

    expect(
      within(dialog()).queryByText(SKIPPED_TIME_MESSAGE),
    ).not.toBeInTheDocument();
  });

  it('keeps the message for a half-typed time while the date changes', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Software Engineer' });
    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const time = within(dialog()).getByLabelText(/^Time/);
    stubBadInput(time, true);
    await user.click(
      within(dialog()).getByRole('button', { name: 'Save new time' }),
    );
    expect(
      await within(dialog()).findByText(
        'Enter a full, valid time, or clear it.',
      ),
    ).toBeInTheDocument();

    const date = within(dialog()).getByLabelText(/^Date/);
    await user.clear(date);
    await user.type(date, '2026-11-12');

    expect(
      within(dialog()).getByText('Enter a full, valid time, or clear it.'),
    ).toBeInTheDocument();
    expect(bodies).toStrictEqual([]);
  });
});
