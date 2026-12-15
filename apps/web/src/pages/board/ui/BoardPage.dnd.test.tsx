import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  type BoardLayoutOptions,
  stubBoardLayout,
} from '../../../../test/board-layout';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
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
) {
  installDesktopLayout();
  stubBoardLayout(layout);
  server.use(boardReturns(board));
  const rendered = renderRoutes(routes);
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

  it('removes the insertion line after a drop and after Escape', async () => {
    const { link } = await renderDesktopBoard(fullBoard());

    await pickUpWithMouse(link, 3);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 95 });
    await announced('Acme Corp is over Screening, position 2 of 4.');
    expect(insertionLines()).toHaveLength(1);
    fireEvent.mouseUp(link, { clientX: 640, clientY: 95 });
    await announced('Dropped Acme Corp in Screening, position 2 of 4.');
    expect(insertionLines()).toEqual([]);

    // A second drag, cancelled with Escape.
    fireEvent.mouseDown(link, { button: 0, clientX: 340, clientY: 60 });
    fireEvent.mouseMove(link, { clientX: 340, clientY: 70 });
    await announced('Picked up Acme Corp. Applied, position 1 of 3.');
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

  it('clears the marks after a drop and after Escape', async () => {
    const { link } = await renderDesktopBoard();

    await pickUpWithMouse(link);
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    fireEvent.mouseUp(link, { clientX: 640, clientY: 60 });
    await announced('Dropped Acme Corp in Screening, position 1 of 2.');
    expect(stageSections().filter(isDropTarget)).toEqual([]);

    // A second drag, cancelled with Escape.
    fireEvent.mouseDown(link, { button: 0, clientX: 340, clientY: 60 });
    fireEvent.mouseMove(link, { clientX: 340, clientY: 70 });
    await announced('Picked up Acme Corp. Applied, position 1 of 2.');
    fireEvent.mouseMove(link, { clientX: 640, clientY: 60 });
    await announced('Acme Corp is over Screening, position 1 of 2.');
    expect(stageOf('Screening')).toHaveAttribute('data-drop-target');
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await announced('Move cancelled.');
    expect(stageSections().filter(isDropTarget)).toEqual([]);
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

describe('BoardPage cards and the keyboard', () => {
  it('opens the application with Enter', async () => {
    const { link, router } = await renderDesktopBoard();
    const user = userEvent.setup();

    act(() => link.focus());
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Application page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/applications/${acme.id}`);
  });

  it('leaves Space to the browser and describes no keyboard drag', async () => {
    const { link } = await renderDesktopBoard();

    act(() => link.focus());

    // Not prevented, so nothing picked the card up.
    expect(fireEvent.keyDown(link, { key: ' ', code: 'Space' })).toBe(true);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(link).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/press (the )?space/i)).not.toBeInTheDocument();
  });
});

describe('BoardPage drag and drop markup', () => {
  it('keeps the card a link in a plain list item', async () => {
    const { link } = await renderDesktopBoard();

    expect(link).toHaveAttribute('href', `/applications/${acme.id}`);

    // The list item carries the drag listeners only: no role and no tab stop of its own.
    const item = link.closest('li');
    expect(item).toContainElement(link);
    expect(item).not.toHaveAttribute('tabindex');
    expect(item).not.toHaveAttribute('role');
  });

  it('has no drag and drop on mobile', async () => {
    installMatchMedia();
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await screen.findByRole('link', { name: /^Acme Corp/ });

    // dnd kit always adds its live region, so without it there is no drag and drop.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
