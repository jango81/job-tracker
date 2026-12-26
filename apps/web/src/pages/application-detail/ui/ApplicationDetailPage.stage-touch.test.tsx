import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { END_OF_STAGE_POSITION } from '@/features/move-application';
import {
  applicationReturns,
  buildApplication,
  buildStatusChange,
  historyReturns,
} from '../../../../test/msw/handlers/application';
import { moveFails, moveSucceeds } from '../../../../test/msw/handlers/board';
import { installTouchMobileLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationDetailPage } from './ApplicationDetailPage';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const DETAIL_PATH = `/applications/${APPLICATION_ID}`;
const ANNOUNCEMENT = 'Moved Lumo Health to the end of Offer.';

const SAVED = buildApplication({
  id: APPLICATION_ID,
  company: 'Lumo Health',
  role: 'Software Engineer',
  status: 'interview',
});
const CREATED_IN_APPLIED = buildStatusChange({
  fromStatus: null,
  toStatus: 'applied',
  changedAt: '2026-11-07T10:15:30.000Z',
});

function renderDetail() {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      { path: '/applications/:id', element: <ApplicationDetailPage /> },
    ],
    { initialEntries: [DETAIL_PATH] },
  );
}

/** A promise that the test settles, to hold a response open. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

function stageSelect() {
  return screen.getByRole('combobox', { name: 'Stage' });
}

/** Opens the native select with a press, then picks the stage, as a phone does. */
async function chooseStage(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(stageSelect());
  await user.selectOptions(stageSelect(), name);
}

/** The Retry button of the failure toast, once it can be clicked (as in the Radix stage tests). */
async function findRetry() {
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: /Notifications/ }),
    ).not.toHaveStyle({ pointerEvents: 'none' }),
  );
  return retry;
}

describe('ApplicationDetailPage stage change on a touch phone', () => {
  beforeEach(() => {
    installTouchMobileLayout();
    server.use(applicationReturns(SAVED), historyReturns([CREATED_IN_APPLIED]));
  });

  it('shows the native select as a real select with the current stage', async () => {
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    expect(stageSelect().tagName).toBe('SELECT');
    expect(stageSelect()).toHaveValue('interview');
  });

  it('sends the chosen stage to the end of it, as the Radix select does', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    await chooseStage(user, 'Offer');

    await waitFor(() =>
      expect(bodies).toEqual([
        { status: 'offer', position: END_OF_STAGE_POSITION },
      ]),
    );
  });

  it('shows the new stage in the select before the save answers', async () => {
    const user = userEvent.setup();
    const save = gate();
    server.use(moveSucceeds(() => save.opened));
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    await chooseStage(user, 'Offer');

    await waitFor(() => expect(stageSelect()).toHaveValue('offer'));
    act(() => save.open());
  });

  it('puts the select back to the old stage when the save fails, and Retry sends it again', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(moveFails());
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    await chooseStage(user, 'Offer');

    expect(
      await screen.findByText("Couldn't move Lumo Health."),
    ).toBeInTheDocument();
    expect(stageSelect()).toHaveValue('interview');
    expect(within(titleRow()).queryByText('Offer')).not.toBeInTheDocument();

    const retry = await findRetry();
    server.use(
      moveSucceeds(async (request) => {
        bodies.push(await request.json());
        // The API now answers with the saved stage, as the refetch after the move will.
        server.use(applicationReturns({ ...SAVED, status: 'offer' }));
      }),
    );
    await user.click(retry);

    await waitFor(() =>
      expect(bodies).toEqual([
        { status: 'offer', position: END_OF_STAGE_POSITION },
      ]),
    );
    await waitFor(() => expect(stageSelect()).toHaveValue('offer'));
  });

  it('announces the stage change in the live region', async () => {
    const user = userEvent.setup();
    server.use(moveSucceeds());
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    await chooseStage(user, 'Offer');

    expect(await screen.findByText(ANNOUNCEMENT)).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('clears the announcement on a press and announces the same change again', async () => {
    const user = userEvent.setup();
    server.use(moveSucceeds());
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Software Engineer' });

    await chooseStage(user, 'Offer');
    expect(await screen.findByText(ANNOUNCEMENT)).toBeInTheDocument();

    await user.click(stageSelect());
    expect(screen.queryByText(ANNOUNCEMENT)).not.toBeInTheDocument();

    await user.selectOptions(stageSelect(), 'Interview');
    await user.click(stageSelect());
    await user.selectOptions(stageSelect(), 'Offer');
    expect(await screen.findByText(ANNOUNCEMENT)).toBeInTheDocument();
  });
});

function titleRow(): HTMLElement {
  const title = screen.getByRole('heading', { level: 1 });
  return title.parentElement ?? title;
}
