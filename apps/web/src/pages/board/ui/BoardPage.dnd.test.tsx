import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import {
  type BoardLayoutOptions,
  stubBoardLayout,
} from '../../../../test/board-layout';
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
  moveFails,
  moveSucceeds,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [
  { path: '/', Component: BoardPage },
  { path: '/applications/:id', Component: () => <p>Application page</p> },
];

// Applied holds Acme Corp (first) and Lumo Health; Screening holds Birchway; Interview is empty.
const acme = buildBoardCard({ company: 'Acme Corp' });
const lumo = buildBoardCard({ company: 'Lumo Health' });
const birchway = buildBoardCard({ company: 'Birchway' });

function sampleBoard() {
  return buildBoard({
    applied: [acme, lumo],
    screening: [birchway],
  });
}

/** Three cards in Applied and three in Screening, so the gaps and the end slots can be told apart. */
function fullBoard() {
  return buildBoard({
    applied: [acme, lumo, buildBoardCard({ company: 'Northwind' })],
    screening: [
      birchway,
      buildBoardCard({ company: 'Contoso' }),
      buildBoardCard({ company: 'Fabrikam' }),
    ],
  });
}

async function renderDesktopBoard(
  board = sampleBoard(),
  layout: BoardLayoutOptions = {},
  initialEntries = ['/'],
) {
  installDesktopLayout();
  stubBoardLayout(layout);
  // The drops of the drag tests are saved; a test about the save adds its own handler.
  server.use(boardReturns(board), moveSucceeds());
  const rendered = renderRoutes(routes, { initialEntries });
  // The card is on screen once the board has loaded.
  const link = await screen.findByRole('link', { name: /^Acme Corp/ });
  return { ...rendered, link };
}

/** The section of one stage, found by its heading. */
function stageOf(name: string): HTMLElement {
  const section = screen.getByRole('heading', { name }).closest('section');
  if (section === null) throw new Error(`No stage section named ${name}`);
  return section;
}

function stageSections(): HTMLElement[] {
  const region = screen.getByRole('region', { name: 'Stages' });
  return Array.from(region.querySelectorAll('section'));
}

function isDropTarget(section: HTMLElement): boolean {
  return section.hasAttribute('data-drop-target');
}

/** The card items that carry an insertion line, anywhere on the board. */
function insertionLines(): HTMLElement[] {
  const region = screen.getByRole('region', { name: 'Stages' });
  return Array.from(region.querySelectorAll<HTMLElement>('[data-insert]'));
}

/** The list item of a card, found by its link name. */
function listItemOf(name: RegExp): HTMLElement {
  const item = screen.getByRole('link', { name }).closest('li');
  if (item === null) throw new Error(`No list item for ${name}`);
  return item;
}

/** What a card shows of its last move. The attribute sets the opacity or the border in the CSS. */
function moveStateOf(name: RegExp): string | undefined {
  return listItemOf(name).querySelector<HTMLElement>('[data-move-state]')
    ?.dataset.moveState;
}

/** The text of the dnd kit live region, which carries every announcement of a drag. */
function announced(text: string) {
  return waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(text),
  );
}

/** Presses the mouse on the card and moves it past the 5 px that start a drag. */
async function pickUpWithMouse(link: HTMLElement, stageSize = 2) {
  // fireEvent, not user-event: user-event dispatches its own click after the release, at a time
  // the test does not control. Applied is the second column (Wishlist comes first and is empty), so
  // its cards start at x = 300; Screening starts at x = 600 and Interview at x = 900.
  fireEvent.mouseDown(link, { button: 0, clientX: 340, clientY: 60 });
  fireEvent.mouseMove(link, { clientX: 340, clientY: 70 });
  await announced(`Picked up Acme Corp. Applied, position 1 of ${stageSize}.`);
}

describe('BoardPage drag and drop with the mouse', () => {
  it('drags a card pressed on its logo', async () => {
    const logoKey = '0123456789abcdef'.repeat(4);
    await renderDesktopBoard(
      buildBoard({ applied: [{ ...acme, logoKey }, lumo] }),
    );
    const image = screen.getByRole('presentation', { hidden: true });

    await pickUpWithMouse(image);

    fireEvent.mouseUp(image, { clientX: 340, clientY: 70 });
  });

  it('opens the application on a plain click', async () => {
    const { link, router } = await renderDesktopBoard();
    const user = userEvent.setup();

    await user.click(link);

    expect(await screen.findByText('Application page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/applications/${acme.id}`);
  });

  it('announces each stage the card is over, an empty stage included, and the drop', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    fireEvent.mouseMove(link, { clientX: 940, clientY: 60 });
    await announced('Acme Corp is over Interview, position 1 of 1.');
    fireEvent.mouseUp(link, { clientX: 940, clientY: 60 });

    await announced('Dropped Acme Corp in Interview, position 1 of 1.');
  });

  it('announces a move down inside its stage', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 340, clientY: 120 });

    await announced('Acme Corp is over Applied, position 2 of 2.');
  });

  it('is not over a stage that is scrolled out of the Stages region', async () => {
    // The region starts at x = 330, so Wishlist (x 0 to 240, scrolled out) is clipped away, while
    // the pointer at x = 100 is still inside Wishlist's own rect.
    const { link } = await renderDesktopBoard(sampleBoard(), {
      regionLeft: 330,
    });

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 100, clientY: 60 });

    await announced('Acme Corp is not over a stage.');
  });

  it('follows the pointer height in another stage, from the header to below the cards', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    // The header, the gap between the first two cards, and the space below the last card.
    fireEvent.mouseMove(link, { clientX: 640, clientY: 10 });
    await announced('Acme Corp is over Screening, position 1 of 4.');
    fireEvent.mouseMove(link, { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    fireEvent.mouseMove(link, { clientX: 640, clientY: 400 });
    await announced('Acme Corp is over Screening, position 4 of 4.');
  });

  it('makes room inside the stage while the card is over another slot', async () => {
    const { link } = await renderDesktopBoard(fullBoard());
    const next = screen.getByRole('link', { name: /^Lumo Health/ });

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 340, clientY: 120 });
    await announced('Acme Corp is over Applied, position 2 of 3.');

    // The style is the only trace: the DOM order stays the same during a drag.
    expect(next.closest('li')).toHaveStyle({
      transform: 'translate3d(0, -60px, 0)',
    });
    // The shift animates: dnd kit drops the transition when the item list changes identity.
    expect(next.closest('li')?.style.transition).toMatch(/^transform 200ms/);
    fireEvent.mouseMove(link, { clientX: 340, clientY: 200 });
    await announced('Acme Corp is over Applied, position 3 of 3.');
    expect(next.closest('li')?.style.transition).toMatch(/^transform 200ms/);
  });

  it('takes the dragged card out of the list and brings it back after a cancel', async () => {
    const { link } = await renderDesktopBoard(fullBoard());
    const item = link.closest('li');
    expect(item).not.toHaveAttribute('data-dragging');

    await pickUpWithMouse(link, 3);
    // The attribute hides the item in the CSS.
    expect(item).toHaveAttribute('data-dragging');
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });

    await waitFor(() => expect(item).not.toHaveAttribute('data-dragging'));
  });

  it('closes the gap of the dragged card while it is outside its stage', async () => {
    const { link } = await renderDesktopBoard(fullBoard());
    const itemOf = (name: RegExp) =>
      screen.getByRole('link', { name }).closest('li');
    // The height of the dragged card and the gap between two cards.
    const closed = 'translate3d(0, calc(-50px - var(--card-gap)), 0)';

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 4.');
    expect(itemOf(/^Lumo Health/)?.style.transform).toBe(closed);
    expect(itemOf(/^Northwind/)?.style.transform).toBe(closed);
    expect(itemOf(/^Birchway/)?.style.transform).toBe('');

    // Between two stages the gap stays closed.
    fireEvent.mouseMove(link, { clientX: 570, clientY: 60 });
    await announced('Acme Corp is not over a stage.');
    expect(itemOf(/^Lumo Health/)?.style.transform).toBe(closed);

    // Back over its own first slot, the gap opens again.
    fireEvent.mouseMove(link, { clientX: 340, clientY: 60 });
    await announced('Picked up Acme Corp. Applied, position 1 of 3.');
    expect(itemOf(/^Lumo Health/)?.style.transform).not.toBe(closed);
  });

  it('moves a card to the end of its stage when it is dropped below the last card', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 340, clientY: 400 });
    await announced('Acme Corp is over Applied, position 3 of 3.');
    fireEvent.mouseUp(link, { clientX: 340, clientY: 400 });

    await announced('Dropped Acme Corp in Applied, position 3 of 3.');
  });

  it('draws the insertion line before the card in the gap above it, in another stage', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    // The gap between Birchway and Contoso in Screening.
    fireEvent.mouseMove(link, { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');

    expect(listItemOf(/^Contoso/)).toHaveAttribute('data-insert', 'before');
    expect(insertionLines()).toHaveLength(1);
  });

  it('draws the insertion line after the last card at the end slot of another stage', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 400 });
    await announced('Acme Corp is over Screening, position 4 of 4.');

    expect(listItemOf(/^Fabrikam/)).toHaveAttribute('data-insert', 'after');
    expect(insertionLines()).toHaveLength(1);
  });

  it('draws no insertion line in the stage the card came from', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 340, clientY: 120 });
    await announced('Acme Corp is over Applied, position 2 of 3.');

    expect(insertionLines()).toEqual([]);
  });

  it('draws no insertion line over an empty stage, only its highlight', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 940, clientY: 60 });
    await announced('Acme Corp is over Interview, position 1 of 1.');

    expect(insertionLines()).toEqual([]);
    expect(stageOf('Interview')).toHaveAttribute('data-drop-target');
  });

  it('removes the insertion line after a drop', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    expect(insertionLines()).toHaveLength(1);
    fireEvent.mouseUp(link, { clientX: 640, clientY: 95 });
    await announced('Dropped Acme Corp in Screening, position 2 of 4.');
    expect(insertionLines()).toEqual([]);
  });

  it('removes the insertion line after Escape', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    expect(insertionLines()).toHaveLength(1);
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await announced('Move cancelled.');
    expect(insertionLines()).toEqual([]);
  });

  it('marks the stage under the pointer, over one of its cards', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    // Birchway is the first card of Screening: the pointer is over the card, not the empty stage.
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');

    expect(stageOf('Screening')).toHaveAttribute('data-drop-target');
    expect(stageOf('Interview')).not.toHaveAttribute('data-drop-target');
    expect(stageOf('Wishlist')).not.toHaveAttribute('data-drop-target');
  });

  it('marks the stage under the pointer over its empty space', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 940, clientY: 60 });
    await announced('Acme Corp is over Interview, position 1 of 1.');

    expect(stageOf('Interview')).toHaveAttribute('data-drop-target');
    expect(stageOf('Screening')).not.toHaveAttribute('data-drop-target');
  });

  it('marks the stage the card came from only while the card is over it', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    expect(stageSections().filter(isDropTarget)).toEqual([stageOf('Applied')]);

    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    expect(stageSections().filter(isDropTarget)).toEqual([
      stageOf('Screening'),
    ]);
  });

  it('marks no stage in the gap between two stages', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 570, clientY: 60 });
    await announced('Acme Corp is not over a stage.');

    expect(stageSections().filter(isDropTarget)).toEqual([]);
  });

  it('clears the mark of the stage after a drop', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    fireEvent.mouseUp(link, { clientX: 640, clientY: 60 });
    await announced('Dropped Acme Corp in Screening, position 1 of 2.');
    expect(stageSections().filter(isDropTarget)).toEqual([]);
  });

  it('clears the mark of the stage after Escape', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    expect(stageOf('Screening')).toHaveAttribute('data-drop-target');
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await announced('Move cancelled.');
    expect(stageSections().filter(isDropTarget)).toEqual([]);
  });

  it('lifts the copy in the overlay, not the card in the list', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);

    // The copy is inert and hidden from assistive technology, so no role query reaches it.
    const lifted = document.querySelectorAll('[data-lifted]');
    expect(lifted).toHaveLength(1);
    expect(lifted[0]?.closest('[inert]')).toHaveTextContent('Acme Corp');
    expect(link).not.toContainElement(lifted[0] as HTMLElement);
  });

  it('marks the Stages region while a card is dragged, until the drop', async () => {
    const { link } = await renderDesktopBoard();
    const region = screen.getByRole('region', { name: 'Stages' });
    expect(region).not.toHaveAttribute('data-dragging');

    await pickUpWithMouse(link);
    expect(region).toHaveAttribute('data-dragging');

    fireEvent.mouseUp(link, { clientX: 340, clientY: 70 });
    await waitFor(() => expect(region).not.toHaveAttribute('data-dragging'));
  });

  it('clears the Stages region mark when the drag is cancelled with Escape', async () => {
    const { link } = await renderDesktopBoard();
    const region = screen.getByRole('region', { name: 'Stages' });

    await pickUpWithMouse(link);
    expect(region).toHaveAttribute('data-dragging');

    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(region).not.toHaveAttribute('data-dragging'));
  });

  it('cancels the drag with Escape', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });

    await announced(
      'Move cancelled. Acme Corp is back in Applied, position 1 of 2.',
    );
  });

  it('does not follow the link when a mouse drag ends on the card', async () => {
    const { link, router } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseUp(link, { clientX: 340, clientY: 70 });
    // The browser clicks the link right after the release; the guard must cancel that click.
    const followed = fireEvent.click(link, { detail: 1 });

    expect(followed).toBe(false);
    await announced('Acme Corp stays in Applied, position 1 of 2.');
    expect(router.state.location.pathname).toBe('/');
  });
});

/** The companies of a stage in the order on screen. */
function companiesIn(name: string): string[] {
  const companies = [
    'Acme Corp',
    'Lumo Health',
    'Northwind',
    'Birchway',
    'Contoso',
    'Fabrikam',
  ];
  return within(stageOf(name))
    .queryAllByRole('listitem')
    .map(
      (item) =>
        companies.find((company) => item.textContent?.includes(company)) ?? '?',
    );
}

/** Collects the bodies of the move requests and holds their answers until `release` is called. */
function holdMoves() {
  const bodies: unknown[] = [];
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    moveSucceeds(async (request) => {
      bodies.push(await request.json());
      await released;
    }),
  );
  return { bodies, release: () => release() };
}

/** The card that every test here drags, wherever it is on the board. */
function dragged(): HTMLElement {
  return screen.getByRole('link', { name: /^Acme Corp/ });
}

/** Renders the board with the move requests held, and picks up Acme Corp. */
async function startHeldDrag(
  board: ReturnType<typeof buildBoard>,
  initialEntries?: string[],
) {
  const { link, queryClient } = await renderDesktopBoard(
    board,
    {},
    initialEntries,
  );
  const moves = holdMoves();
  const applied = board.columns.find(({ status }) => status === 'applied');
  await pickUpWithMouse(link, applied?.cards.length);
  return { ...moves, queryClient };
}

describe('BoardPage saving a dropped card', () => {
  it('shows the card in its new stage in the same commit as the drop', async () => {
    const { bodies, release } = await startHeldDrag(fullBoard());

    fireEvent.mouseMove(dragged(), { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    fireEvent.mouseUp(dragged(), { clientX: 640, clientY: 95 });

    // No waiting here, on purpose: a later commit would paint the old order first.
    expect(companiesIn('Applied')).toEqual(['Lumo Health', 'Northwind']);
    expect(companiesIn('Screening')).toEqual([
      'Birchway',
      'Acme Corp',
      'Contoso',
      'Fabrikam',
    ]);
    await waitFor(() =>
      expect(bodies).toEqual([{ status: 'screening', position: 1 }]),
    );
    release();
  });

  it('marks the card as saving from the drop until the answer', async () => {
    const { release } = await startHeldDrag(fullBoard());

    fireEvent.mouseMove(dragged(), { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    fireEvent.mouseUp(dragged(), { clientX: 640, clientY: 95 });

    // No waiting here, on purpose: the mark is in the same commit as the new place.
    expect(moveStateOf(/^Acme Corp/)).toBe('saving');
    expect(moveStateOf(/^Birchway/)).toBeUndefined();
    release();
    await waitFor(() => expect(moveStateOf(/^Acme Corp/)).toBeUndefined());
  });

  it('reorders a card inside its stage', async () => {
    const { bodies, release } = await startHeldDrag(fullBoard());

    fireEvent.mouseMove(dragged(), { clientX: 340, clientY: 120 });
    await announced('Acme Corp is over Applied, position 2 of 3.');
    fireEvent.mouseUp(dragged(), { clientX: 340, clientY: 120 });

    expect(companiesIn('Applied')).toEqual([
      'Lumo Health',
      'Acme Corp',
      'Northwind',
    ]);
    await waitFor(() =>
      expect(bodies).toEqual([{ status: 'applied', position: 1 }]),
    );
    release();
  });

  it('sends the position on the full board while the board is filtered', async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const step = { nextStepAt: soon, nextStepLabel: 'Call' };
    // Contoso has no next step, so the filter hides it above Fabrikam.
    const board = buildBoard({
      applied: [buildBoardCard({ company: 'Acme Corp', ...step })],
      screening: [
        buildBoardCard({ company: 'Contoso' }),
        buildBoardCard({ company: 'Fabrikam', ...step }),
      ],
    });
    const { bodies, release } = await startHeldDrag(board, ['/?filter=soon']);
    expect(companiesIn('Screening')).toEqual(['Fabrikam']);

    fireEvent.mouseMove(dragged(), { clientX: 640, clientY: 50 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    fireEvent.mouseUp(dragged(), { clientX: 640, clientY: 50 });

    expect(companiesIn('Screening')).toEqual(['Acme Corp', 'Fabrikam']);
    await waitFor(() =>
      expect(bodies).toEqual([{ status: 'screening', position: 1 }]),
    );
    release();
  });

  it.each([
    ['on its own slot', 340, 'Picked up Acme Corp. Applied, position 1 of 3.'],
    ['outside the stages', 570, 'Acme Corp is not over a stage.'],
  ])('sends nothing for a drop %s', async (_name, clientX, text) => {
    const { bodies, queryClient } = await startHeldDrag(fullBoard());

    fireEvent.mouseMove(dragged(), { clientX, clientY: 60 });
    await announced(text);
    fireEvent.mouseUp(dragged(), { clientX, clientY: 60 });

    expect(queryClient.getMutationCache().getAll()).toEqual([]);
    expect(bodies).toEqual([]);
    expect(companiesIn('Applied')).toEqual([
      'Acme Corp',
      'Lumo Health',
      'Northwind',
    ]);
  });

  it('returns the card to its stage when the save fails', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    await startHeldDrag(fullBoard());
    server.use(moveFails());

    fireEvent.mouseMove(dragged(), { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    fireEvent.mouseUp(dragged(), { clientX: 640, clientY: 95 });
    expect(companiesIn('Screening')).toContain('Acme Corp');

    expect(
      await screen.findByText("Couldn't move Acme Corp."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(companiesIn('Applied')).toEqual([
        'Acme Corp',
        'Lumo Health',
        'Northwind',
      ]),
    );
    expect(companiesIn('Screening')).not.toContain('Acme Corp');
    expect(moveStateOf(/^Acme Corp/)).toBe('rolled-back');
  });
});

/** Lets the pending state updates and announcements of the last event run, as a frame would. */
function settle() {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

describe('BoardPage Move button and the drag', () => {
  it('does not start a drag from a mouse press on the Move button, while a press on the card does', async () => {
    await renderDesktopBoard();
    const button = screen.getByRole('button', {
      name: 'Move Acme Corp to another stage',
    });

    // The press and the move on the Move button, with the mouse still down.
    fireEvent.mouseDown(button, { button: 0, clientX: 340, clientY: 60 });
    fireEvent.mouseMove(button, { clientX: 340, clientY: 70 });
    await settle();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(listItemOf(/^Acme Corp/)).not.toHaveAttribute('data-dragging');
    fireEvent.mouseUp(button, { clientX: 340, clientY: 70 });

    // Control: the same press and move on the card link start a drag.
    const link = screen.getByRole('link', { name: /^Acme Corp/ });
    await pickUpWithMouse(link);
    fireEvent.mouseUp(link, { clientX: 340, clientY: 70 });
    await announced('Acme Corp stays in Applied, position 1 of 2.');
  });

  it('does not start a drag from a touch on the Move button, while a touch on the card does', async () => {
    await renderDesktopBoard();
    const button = screen.getByRole('button', {
      name: 'Move Acme Corp to another stage',
    });
    const link = screen.getByRole('link', { name: /^Acme Corp/ });
    // The touch sensor waits 250 ms before it starts a drag, so the timer is driven by hand.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.touchStart(button, {
        touches: [{ clientX: 340, clientY: 60 }],
      });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      expect(listItemOf(/^Acme Corp/)).not.toHaveAttribute('data-dragging');
      fireEvent.touchEnd(button);

      // Control: the same hold on the card link starts a drag.
      fireEvent.touchStart(link, {
        touches: [{ clientX: 340, clientY: 60 }],
      });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.getByRole('status')).toHaveTextContent(
        'Picked up Acme Corp. Applied, position 1 of 2.',
      );
      fireEvent.touchEnd(link);
    } finally {
      vi.useRealTimers();
    }
  });
});
