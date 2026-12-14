import {
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  type BoardCardFixture,
  type BoardFixture,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { boardCollisionDetection } from './collision-detection';
import { boardKeyboardCoordinates } from './keyboard-coordinates';

/*
 * The keyboard path of the board in a real dnd kit context. jsdom has no layout, so the rects of
 * the stages and cards are stubbed from their position in the board: stage n starts at x = 300 n,
 * and its cards are stacked 60 px apart from y = 40.
 */

const STAGE_SPACING = 300;
const STAGE_HEIGHT = 400;
const CARD_TOP = 40;
const CARD_SPACING = 60;
const CARD_HEIGHT = 50;
const WIDTH = 240;

type Box = { left: number; top: number; width: number; height: number };

/** Cards that are not dragged get their own company name, so the dragged card is the only "Acme Corp". */
let otherCardCount = 0;
function otherCard(): BoardCardFixture {
  otherCardCount += 1;
  return buildBoardCard({ company: `Other company ${otherCardCount}` });
}

function layoutOf(board: BoardFixture): Map<string, Box> {
  const boxes = new Map<string, Box>();
  board.columns.forEach((column, stageIndex) => {
    const left = stageIndex * STAGE_SPACING;
    boxes.set(column.status, {
      left,
      top: 0,
      width: WIDTH,
      height: STAGE_HEIGHT,
    });
    column.cards.forEach((card, cardIndex) => {
      boxes.set(card.id, {
        left,
        top: CARD_TOP + cardIndex * CARD_SPACING,
        width: WIDTH,
        height: CARD_HEIGHT,
      });
    });
  });
  return boxes;
}

function Stage({ status, children }: { status: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: status });
  return (
    <div ref={setNodeRef} data-id={status}>
      {children}
    </div>
  );
}

function Card({
  id,
  status,
  company,
}: {
  id: string;
  status: string;
  company: string;
}) {
  const { setNodeRef: setDropRef } = useDroppable({ id, data: { status } });
  const {
    setNodeRef: setDragRef,
    attributes,
    listeners,
  } = useDraggable({
    id,
    data: { status },
  });
  return (
    <div
      ref={(node) => {
        setDropRef(node);
        setDragRef(node);
      }}
      data-id={id}
      {...attributes}
      {...listeners}
    >
      {company}
    </div>
  );
}

interface Handlers {
  onDragOver: (event: DragOverEvent) => void;
  onDragEnd: (event: DragEndEvent) => void;
}

function KeyboardBoard({
  board,
  onDragOver,
  onDragEnd,
}: { board: BoardFixture } & Handlers) {
  const sensors = useSensors(
    useSensor(KeyboardSensor, { coordinateGetter: boardKeyboardCoordinates }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={boardCollisionDetection}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
    >
      {board.columns.map((column) => (
        <Stage key={column.status} status={column.status}>
          {column.cards.map((card: BoardCardFixture) => (
            <Card
              key={card.id}
              id={card.id}
              status={column.status}
              company={card.company}
            />
          ))}
        </Stage>
      ))}
    </DndContext>
  );
}

function stubLayout(board: BoardFixture) {
  const boxes = layoutOf(board);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const box = boxes.get(this.getAttribute('data-id') ?? '') ?? {
        left: 0,
        top: 0,
        width: 0,
        height: 0,
      };
      return {
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        toJSON: () => ({}),
      } as DOMRect;
    },
  );
}

/** Lets the sensor attach its key listener, then waits for dnd kit to report the over id. */
async function pressKey(user: ReturnType<typeof userEvent.setup>, key: string) {
  await user.keyboard(key);
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function setup(board: BoardFixture) {
  stubLayout(board);
  const handlers: Handlers = {
    onDragOver: vi.fn<(event: DragOverEvent) => void>(),
    onDragEnd: vi.fn<(event: DragEndEvent) => void>(),
  };
  render(<KeyboardBoard board={board} {...handlers} />);
  return handlers;
}

/** The droppable id the dragged card is over after the latest drag event. */
function lastOver(handlers: Handlers): string | null {
  const calls = vi.mocked(handlers.onDragOver).mock.calls;
  const last = calls.at(-1)?.[0];
  return last?.over ? String(last.over.id) : null;
}

describe('board keyboard drag (dnd kit)', () => {
  it('moves the card to the same index of the next stage when it has cards', async () => {
    const [a1, a2] = [buildBoardCard({ company: 'Acme Corp' }), otherCard()];
    const s1 = buildBoardCard({ company: 'Lumo Health' });
    const board = buildBoard({ applied: [a1, a2], screening: [s1] });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await pressKey(user, '{ArrowRight}');

    // Index 0 in screening is the card Lumo Health: the card goes before it.
    await waitFor(() => expect(lastOver(handlers)).toBe(s1.id));
  });

  it('lands on the end slot of a shorter stage, which is the stage itself', async () => {
    const [a1, a2, a3] = [
      buildBoardCard({ company: 'Acme Corp' }),
      otherCard(),
      otherCard(),
    ];
    const s1 = otherCard();
    const board = buildBoard({ applied: [a1, a2, a3], screening: [s1] });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await pressKey(user, '{ArrowDown}');
    await pressKey(user, '{ArrowDown}');
    await waitFor(() => expect(lastOver(handlers)).toBe(a3.id));

    await pressKey(user, '{ArrowRight}');

    // Index 2 clamps to the end of screening (one card), which is the stage itself.
    await waitFor(() => expect(lastOver(handlers)).toBe('screening'));
  });

  it('visits an empty stage and does not skip it', async () => {
    const a1 = buildBoardCard({ company: 'Acme Corp' });
    const board = buildBoard({ applied: [a1] });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await pressKey(user, '{ArrowRight}');
    await waitFor(() => expect(lastOver(handlers)).toBe('screening'));

    await pressKey(user, '{ArrowRight}');
    await waitFor(() => expect(lastOver(handlers)).toBe('interview'));
  });

  it('stays in its column at the last card when Down is pressed again', async () => {
    const [a1, a2, a3] = [
      buildBoardCard({ company: 'Acme Corp' }),
      otherCard(),
      otherCard(),
    ];
    const board = buildBoard({
      applied: [a1, a2, a3],
      screening: [otherCard()],
    });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await pressKey(user, '{ArrowDown}');
    await pressKey(user, '{ArrowDown}');
    await waitFor(() => expect(lastOver(handlers)).toBe(a3.id));

    await pressKey(user, '{ArrowDown}');

    expect(lastOver(handlers)).toBe(a3.id);
  });

  it('prevents the default action of an arrow key while dragging', async () => {
    const a1 = buildBoardCard({ company: 'Acme Corp' });
    const board = buildBoard({ applied: [a1] });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await waitFor(() => expect(lastOver(handlers)).toBe(a1.id));

    const notCancelled = fireEvent.keyDown(screen.getByText('Acme Corp'), {
      key: 'ArrowRight',
      code: 'ArrowRight',
    });

    expect(notCancelled).toBe(false);
  });

  it('drops the card on its own slot when no arrow key was pressed', async () => {
    const a1 = buildBoardCard({ company: 'Acme Corp' });
    const board = buildBoard({ applied: [a1] });
    const handlers = setup(board);
    const user = userEvent.setup();

    act(() => screen.getByText('Acme Corp').focus());
    await pressKey(user, ' ');
    await waitFor(() => expect(lastOver(handlers)).toBe(a1.id));
    await pressKey(user, ' ');

    await waitFor(() => expect(handlers.onDragEnd).toHaveBeenCalledTimes(1));
    expect(vi.mocked(handlers.onDragEnd).mock.calls[0]?.[0].over?.id).toBe(
      a1.id,
    );
  });
});
