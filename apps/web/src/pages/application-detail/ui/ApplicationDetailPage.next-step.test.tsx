import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Application } from '@/entities/application';
import { logger } from '@/shared/lib';
import {
  APPLICATION_URL,
  buildApplication,
  buildStatusChange,
  historyReturns,
  updateFails,
} from '../../../../test/msw/handlers/application';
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
      within(card).getByRole('heading', { name: 'Next step' }),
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
