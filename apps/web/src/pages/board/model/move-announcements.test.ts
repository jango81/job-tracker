import type {
  DragCancelEvent,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from '@dnd-kit/core';
import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import {
  createMoveAnnouncements,
  MOVE_INSTRUCTIONS,
} from './move-announcements';

/**
 * dnd kit passes its full event objects; the announcements read only `active.id` and `over.id`,
 * so the tests pass just those two fields.
 */
function eventOf<T>(activeId: string, overId: string | null = null): T {
  return {
    active: { id: activeId },
    over: overId === null ? null : { id: overId },
  } as unknown as T;
}

const acme = buildBoardCard({ company: 'Acme Corp' });
const applied2 = buildBoardCard({ company: 'Lumo Health' });
const applied3 = buildBoardCard({ company: 'Nimbus Labs' });
const interview1 = buildBoardCard({ company: 'Orbit Tech' });
const interview2 = buildBoardCard({ company: 'Pixel Co' });
const interview3 = buildBoardCard({ company: 'Quark Inc' });

/** Acme Corp is the first of three in Applied; Interview has three cards. */
function announcements() {
  const board = buildBoard({
    applied: [acme, applied2, applied3],
    interview: [interview1, interview2, interview3],
  });
  const handlers = createMoveAnnouncements(board.columns);
  return {
    pickUp: (activeId: string) =>
      handlers.onDragStart?.(eventOf<DragStartEvent>(activeId)),
    over: (activeId: string, overId: string | null) =>
      handlers.onDragOver?.(eventOf<DragOverEvent>(activeId, overId)),
    drop: (activeId: string, overId: string | null) =>
      handlers.onDragEnd?.(eventOf<DragEndEvent>(activeId, overId)),
    cancel: (activeId: string) =>
      handlers.onDragCancel?.(eventOf<DragCancelEvent>(activeId)),
  };
}

describe('move announcements', () => {
  it('announces the pick up with the stage and the position of the card', () => {
    expect(announcements().pickUp(acme.id)).toBe(
      'Picked up Acme Corp. Applied, position 1 of 3.',
    );
  });

  it('announces the stage and position when the card is over a card of another stage', () => {
    expect(announcements().over(acme.id, interview2.id)).toBe(
      'Acme Corp is over Interview, position 2 of 4.',
    );
  });

  it('announces the end slot of another stage as the last position', () => {
    expect(announcements().over(acme.id, 'interview')).toBe(
      'Acme Corp is over Interview, position 4 of 4.',
    );
  });

  it('announces a move inside its own stage as over that stage', () => {
    expect(announcements().over(acme.id, applied3.id)).toBe(
      'Acme Corp is over Applied, position 3 of 3.',
    );
  });

  it('announces the pick up again when the card is back over its own slot', () => {
    expect(announcements().over(acme.id, acme.id)).toBe(
      'Picked up Acme Corp. Applied, position 1 of 3.',
    );
  });

  it('announces the pick up again when the card is over its own stage', () => {
    expect(announcements().over(acme.id, 'applied')).toBe(
      'Picked up Acme Corp. Applied, position 1 of 3.',
    );
  });

  it('announces that the card is over no stage when nothing is under it', () => {
    expect(announcements().over(acme.id, null)).toBe(
      'Acme Corp is not over a stage.',
    );
  });

  it('announces the drop with the new stage and position', () => {
    expect(announcements().drop(acme.id, interview2.id)).toBe(
      'Dropped Acme Corp in Interview, position 2 of 4.',
    );
  });

  it('announces that a drop on its own slot leaves the card where it was', () => {
    expect(announcements().drop(acme.id, acme.id)).toBe(
      'Acme Corp stays in Applied, position 1 of 3.',
    );
  });

  it('announces that a drop outside every stage did not move the card', () => {
    expect(announcements().drop(acme.id, null)).toBe(
      'Acme Corp was not moved.',
    );
  });

  it('announces the cancel with the stage and position the card is back in', () => {
    expect(announcements().cancel(acme.id)).toBe(
      'Move cancelled. Acme Corp is back in Applied, position 1 of 3.',
    );
  });

  it('announces nothing for a card that is not on the board', () => {
    expect(announcements().pickUp('unknown-card')).toBeUndefined();
  });

  it('counts only the cards it is given, so a filtered board reads its own positions', () => {
    const filtered = buildBoard({ applied: [acme, applied3] });
    const onFiltered = createMoveAnnouncements(filtered.columns);

    expect(onFiltered.onDragStart?.(eventOf<DragStartEvent>(acme.id))).toBe(
      'Picked up Acme Corp. Applied, position 1 of 2.',
    );
  });

  it('gives the instructions for keyboard use', () => {
    expect(MOVE_INSTRUCTIONS).toBe(
      'Press Enter to open the application. Press Space to pick it up, the arrow keys to move it, Space to drop it, or Escape to cancel.',
    );
  });
});
