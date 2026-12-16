import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { type Board, applicationKeys } from '@/entities/application';
import { DESKTOP_QUERY, logger } from '@/shared/lib';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import {
  BOARD_URL,
  type BoardFixture,
  MOVE_URL,
  boardReturns,
  buildBoard,
  buildBoardCard,
  moveFails,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import type { CardMove } from '../model/card-move';
import { moveCardLocally } from '../model/move-card-locally';
import { BoardPage } from './BoardPage';

// These tests move cards with the Move button only. The drags are in BoardPage.dnd.test.tsx.

const routes = [{ path: '/', Component: BoardPage }];

const acme = buildBoardCard({ company: 'Acme Corp' });
const lumo = buildBoardCard({ company: 'Lumo Health' });
const birchway = buildBoardCard({ company: 'Birchway' });
const contoso = buildBoardCard({ company: 'Contoso' });

// Applied holds Acme Corp (first) and Lumo Health; Screening holds Birchway.
function sampleBoard() {
  return buildBoard({
    applied: [acme, lumo],
    screening: [birchway],
  });
}

function isCardMove(value: unknown): value is CardMove {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof value.status === 'string' &&
    'position' in value &&
    typeof value.position === 'number'
  );
}

/**
 * A server that answers like the API: a move it saves changes what the next load of the board
 * returns. The moves that arrive are kept, to assert the bodies that were sent.
 */
function liveBoard(initial: BoardFixture) {
  let current: Board = initial;
  const moves: unknown[] = [];
  const handlers = [
    http.get(BOARD_URL, () => HttpResponse.json(current)),
    http.patch(MOVE_URL, async ({ params, request }) => {
      const body: unknown = await request.json();
      moves.push(body);
      if (isCardMove(body)) {
        current = moveCardLocally(current, String(params.id), body);
      }
      return HttpResponse.json({});
    }),
  ];
  return { handlers, moves };
}

async function renderDesktopBoard(
  board = sampleBoard(),
  initialEntries = ['/'],
) {
  installDesktopLayout();
  const live = liveBoard(board);
  server.use(...live.handlers);
  const rendered = renderRoutes(routes, { initialEntries });
  // The board is on screen once its cards are.
  await screen.findByRole('link', { name: /^Acme Corp/ });
  return { ...rendered, moves: live.moves };
}

async function renderMobileBoard(board = sampleBoard()) {
  const media = installMatchMedia();
  const live = liveBoard(board);
  server.use(...live.handlers);
  const rendered = renderRoutes(routes, {
    initialEntries: ['/?stage=applied'],
  });
  await screen.findByRole('tab', { name: /^Applied / });
  return { ...rendered, media, moves: live.moves };
}

function moveButton(company: string): HTMLElement {
  return screen.getByRole('button', {
    name: `Move ${company} to another stage`,
  });
}

function heading(): HTMLElement {
  return screen.getByRole('heading', { level: 1, name: 'Board' });
}

describe('BoardPage Move button on desktop', () => {
  it('moves a card to the end of another stage from the keyboard', async () => {
    const { moves } = await renderDesktopBoard();
    const user = userEvent.setup();

    act(() => moveButton('Acme Corp').focus());
    await user.keyboard('{Enter}');

    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    // Applied is the current stage, so the first stage that can be chosen has the focus.
    expect(
      within(dialog).getByRole('button', { name: 'Wishlist' }),
    ).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(
      within(dialog).getByRole('button', { name: 'Screening' }),
    ).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const screening = screen.getByRole('region', { name: 'Screening' });
    expect(
      await within(screening).findByRole('link', { name: /^Acme Corp/ }),
    ).toBeInTheDocument();
    expect(moves).toEqual([{ status: 'screening', position: 1 }]);
    expect(
      screen.getByText('Moved Acme Corp to the end of Screening.'),
    ).toBeInTheDocument();
    // The focus is on the Move button of the card in its new column.
    await waitFor(() =>
      expect(
        within(screening).getByRole('button', {
          name: 'Move Acme Corp to another stage',
        }),
      ).toHaveFocus(),
    );
  });

  it('returns the focus to the Move button of the card when the picker closes with Escape', async () => {
    const { moves } = await renderDesktopBoard();
    const user = userEvent.setup();

    act(() => moveButton('Acme Corp').focus());
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Move Acme Corp' });
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(moveButton('Acme Corp')).toHaveFocus());
    expect(moves).toEqual([]);
  });

  it('sends nothing when the current stage is chosen', async () => {
    const { moves } = await renderDesktopBoard();
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });

    const current = within(dialog).getByRole('button', { name: /^Applied/ });
    expect(current).toHaveAttribute('aria-disabled', 'true');
    await user.click(current);

    expect(dialog).toBeInTheDocument();
    // A choice after it still makes the one move: the earlier click sent nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));
    await waitFor(() =>
      expect(moves).toEqual([{ status: 'screening', position: 1 }]),
    );
  });

  it('sends the position on the full stage when a search hides its cards', async () => {
    const board = buildBoard({
      applied: [acme, lumo],
      screening: [birchway, contoso],
    });
    const { moves } = await renderDesktopBoard(board, ['/?q=Acme']);
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });

    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));

    // Both Screening cards are hidden by the search, and the card goes after them.
    await waitFor(() =>
      expect(moves).toEqual([{ status: 'screening', position: 2 }]),
    );
  });

  it('moves the focus to the heading when a filter hides the card after the move', async () => {
    const overdueAcme = buildBoardCard({
      company: 'Acme Corp',
      nextStepAt: '2020-01-01T09:00:00Z',
    });
    const board = buildBoard({ applied: [overdueAcme, lumo] });
    const { moves } = await renderDesktopBoard(board, ['/?filter=overdue']);
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });

    // A rejected application shows its next step as neutral, so the overdue filter hides it.
    await user.click(within(dialog).getByRole('button', { name: 'Rejected' }));

    await waitFor(() =>
      expect(moves).toEqual([{ status: 'rejected', position: 0 }]),
    );
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('closes the picker when a refetch removes its card, and moves the focus to the heading', async () => {
    const { queryClient } = await renderDesktopBoard();
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    await screen.findByRole('dialog', { name: 'Move Acme Corp' });

    server.use(
      boardReturns(buildBoard({ applied: [lumo], screening: [birchway] })),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(heading()).toHaveFocus());
  });
});

describe('BoardPage Move button on mobile', () => {
  it('returns the focus to the selected stage tab after a move', async () => {
    const { moves } = await renderMobileBoard();
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    expect(dialog).toHaveAttribute('data-placement', 'bottom-sheet');

    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));

    await waitFor(() =>
      expect(moves).toEqual([{ status: 'screening', position: 1 }]),
    );
    // The card left the open stage, so the board stays on Applied with the focus on its tab.
    const applied = await screen.findByRole('tab', { name: /^Applied 1 / });
    expect(applied).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(applied).toHaveFocus());
  });

  it('keeps the picker open when the viewport grows past 768px', async () => {
    const { media } = await renderMobileBoard();
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    expect(
      await screen.findByRole('dialog', { name: 'Move Acme Corp' }),
    ).toHaveAttribute('data-placement', 'bottom-sheet');

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(
      screen.getByRole('dialog', { name: 'Move Acme Corp' }),
    ).toHaveAttribute('data-placement', 'center');
  });
});

describe('BoardPage focus when a card changes column', () => {
  it('returns the card and the focus to its Move button when the save fails', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    await renderDesktopBoard();
    // The failure waits until the test releases it, so the moved card can be seen first.
    let release: () => void = () => {};
    const failed = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(moveFails(() => failed));
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));

    // The card is in its new column while the save runs, and the focus is on its Move button there.
    const screening = screen.getByRole('region', { name: 'Screening' });
    await waitFor(() =>
      expect(
        within(screening).getByRole('button', {
          name: 'Move Acme Corp to another stage',
        }),
      ).toHaveFocus(),
    );

    await act(async () => {
      release();
    });

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    const applied = screen.getByRole('region', { name: 'Applied' });
    expect(
      await within(applied).findByRole('link', { name: /^Acme Corp/ }),
    ).toBeInTheDocument();
    await waitFor(() => expect(moveButton('Acme Corp')).toHaveFocus());
  });

  it('keeps a focus the user moved elsewhere when the save fails', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    await renderDesktopBoard();
    // The failure waits until the test releases it, so the focus can move while the save runs.
    let release: () => void = () => {};
    const failed = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(moveFails(() => failed));
    const user = userEvent.setup();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));

    act(() => moveButton('Lumo Health').focus());
    await act(async () => {
      release();
    });

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    const applied = screen.getByRole('region', { name: 'Applied' });
    expect(
      await within(applied).findByRole('link', { name: /^Acme Corp/ }),
    ).toBeInTheDocument();
    expect(moveButton('Lumo Health')).toHaveFocus();
  });

  it('keeps the focus on the Move button of a card that a refetch moves to another column', async () => {
    const { queryClient } = await renderDesktopBoard();
    act(() => moveButton('Acme Corp').focus());

    server.use(
      boardReturns(
        buildBoard({ applied: [lumo], screening: [birchway, acme] }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    const screening = screen.getByRole('region', { name: 'Screening' });
    await waitFor(() =>
      expect(
        within(screening).getByRole('button', {
          name: 'Move Acme Corp to another stage',
        }),
      ).toHaveFocus(),
    );
  });

  it('does not remember a button the user left with a press', async () => {
    const user = userEvent.setup();
    const { queryClient } = await renderDesktopBoard();
    act(() => moveButton('Acme Corp').focus());
    // A press outside the board: the focus goes to the page, and the card's button is forgotten.
    await user.click(document.body);

    server.use(
      boardReturns(
        buildBoard({ applied: [lumo], screening: [birchway, acme] }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    expect(document.body).toHaveFocus();
  });

  it('does not pull the focus back into the cards after the stage changed and the focus was lost', async () => {
    const { queryClient } = await renderMobileBoard();
    // Focus goes to the tab by the keyboard path, with no pointer press, so only the focus memory can
    // be left to act on it.
    act(() => moveButton('Acme Corp').focus());
    act(() => screen.getByRole('tab', { name: /^Screening / }).focus());
    expect(screen.getByRole('tab', { name: /^Screening / })).toHaveFocus();
    // The focus is lost to the page, then a refetch moves the card into the open stage.
    act(() => (document.activeElement as HTMLElement).blur());

    server.use(
      boardReturns(
        buildBoard({ applied: [lumo], screening: [birchway, acme] }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    const panel = screen.getByRole('tabpanel');
    expect(
      await within(panel).findByRole('link', { name: /^Acme Corp/ }),
    ).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});

describe('BoardPage focus after a layout change, the announcement and the picker', () => {
  it('moves the focus to the selected tab at once when the layout turns mobile and the card button goes', async () => {
    const media = installDesktopLayout();
    server.use(...liveBoard(sampleBoard()).handlers);
    renderRoutes(routes, { initialEntries: ['/?stage=screening'] });
    await screen.findByRole('link', { name: /^Acme Corp/ });
    act(() => moveButton('Acme Corp').focus());

    act(() => {
      media.setMatch(DESKTOP_QUERY, false);
    });

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /^Screening / })).toHaveFocus(),
    );
  });

  it('puts the move in a polite live region', async () => {
    const user = userEvent.setup();
    await renderDesktopBoard();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });

    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));

    const announcement = await screen.findByText(
      'Moved Acme Corp to the end of Screening.',
    );
    expect(announcement.closest('[aria-live]')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('empties the announcement when the picker opens again, so the same move is announced again', async () => {
    const user = userEvent.setup();
    await renderDesktopBoard();
    await user.click(moveButton('Acme Corp'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Screening' }));
    const announcement = await screen.findByText(
      'Moved Acme Corp to the end of Screening.',
    );

    await user.click(moveButton('Acme Corp'));
    await screen.findByRole('dialog', { name: 'Move Acme Corp' });
    expect(announcement).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Interview' }));
    await waitFor(() =>
      expect(announcement).toHaveTextContent(
        'Moved Acme Corp to the end of Interview.',
      ),
    );

    await user.click(moveButton('Acme Corp'));
    await screen.findByRole('dialog', { name: 'Move Acme Corp' });
    expect(announcement).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Screening' }));
    await waitFor(() =>
      expect(announcement).toHaveTextContent(
        'Moved Acme Corp to the end of Screening.',
      ),
    );
  });

  it('keeps the picker open when a refetch moves its card, and marks the new stage as current', async () => {
    const user = userEvent.setup();
    const { queryClient } = await renderDesktopBoard();
    await user.click(moveButton('Acme Corp'));
    await screen.findByRole('dialog', { name: 'Move Acme Corp' });
    expect(screen.getByRole('button', { name: /^Applied/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    server.use(
      boardReturns(
        buildBoard({ applied: [lumo], screening: [birchway, acme] }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Screening/ }),
      ).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(
      screen.getByRole('dialog', { name: 'Move Acme Corp' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: /^Applied/ }),
    ).not.toHaveAttribute('aria-disabled');
  });

  it('does not restore the focus after a Tab left the Move button and the focus ended on the page', async () => {
    const { queryClient } = await renderDesktopBoard();
    act(() => moveButton('Acme Corp').focus());
    // A Tab that leaves the page: the keydown reaches the button, then the focus goes out of the document.
    fireEvent.keyDown(moveButton('Acme Corp'), { key: 'Tab' });
    act(() => moveButton('Acme Corp').blur());
    expect(document.body).toHaveFocus();

    server.use(
      boardReturns(
        buildBoard({ applied: [lumo], screening: [birchway, acme] }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationKeys.board() });
    });

    const screening = screen.getByRole('region', { name: 'Screening' });
    expect(
      await within(screening).findByRole('link', { name: /^Acme Corp/ }),
    ).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});
