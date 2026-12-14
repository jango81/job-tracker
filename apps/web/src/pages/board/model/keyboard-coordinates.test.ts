import { describe, expect, it } from 'vitest';
import { buildBoardCard } from '../../../../test/msw/handlers/board';
import {
  type ArrowKey,
  getNextKeyboardTarget,
  isArrowKey,
} from './keyboard-coordinates';
import type { DropTarget, StageCardIds } from './drop-target';

/** Fresh card ids, built with the test builder, so the ids are valid UUIDs. */
function cardIds(count: number): string[] {
  return Array.from({ length: count }, () => buildBoardCard().id);
}

/**
 * A board with the dragged card in `applied` (two other cards plus itself, so three slots), a
 * shorter `screening` (one card), an empty `interview` and the other stages empty.
 */
function boardStages(): StageCardIds[] {
  return [
    { status: 'wishlist', cardIds: [] },
    { status: 'applied', cardIds: cardIds(3) },
    { status: 'screening', cardIds: cardIds(1) },
    { status: 'interview', cardIds: [] },
    { status: 'offer', cardIds: [] },
    { status: 'rejected', cardIds: [] },
  ];
}

function target(status: DropTarget['status'], index: number, total: number) {
  return { status, index, total };
}

describe('isArrowKey', () => {
  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])(
    'accepts %s',
    (code) => {
      expect(isArrowKey(code)).toBe(true);
    },
  );

  it.each(['Space', 'Enter', 'Escape', 'Tab', 'KeyA'])('rejects %s', (code) => {
    expect(isArrowKey(code)).toBe(false);
  });
});

describe('getNextKeyboardTarget', () => {
  describe('Left and Right move to the adjacent stage', () => {
    it('moves right to the next stage, keeping the index', () => {
      const stages = boardStages();
      const current = target('applied', 0, 3);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowRight'),
      ).toEqual(target('screening', 0, 2));
    });

    it('moves left to the previous stage', () => {
      const stages = boardStages();
      const current = target('screening', 0, 2);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowLeft'),
      ).toEqual(target('applied', 0, 3));
    });

    it('visits an empty stage and does not skip it', () => {
      const stages = boardStages();
      const current = target('screening', 0, 2);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowRight').status,
      ).toBe('interview');
    });

    it('clamps the index to the end of a shorter stage', () => {
      const stages = boardStages();
      const current = target('applied', 2, 3);

      // screening holds one card, so the end slot (index 1) is the furthest the card can go.
      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowRight'),
      ).toEqual(target('screening', 1, 2));
    });

    it('puts an index into an empty stage at its only slot', () => {
      const stages = boardStages();
      const current = target('screening', 1, 2);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowRight'),
      ).toEqual(target('interview', 0, 1));
    });

    it('moves back into the card own stage without adding an extra slot', () => {
      // screening has three cards here, so index 3 (its end slot) is valid there.
      const stages = boardStages().map((stage) =>
        stage.status === 'screening'
          ? { ...stage, cardIds: cardIds(3) }
          : stage,
      );
      const current = target('screening', 3, 4);

      // applied is the source stage with three slots: the end slot index 3 does not exist there.
      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowLeft'),
      ).toEqual(target('applied', 2, 3));
    });

    it('does nothing left of Wishlist', () => {
      const stages = boardStages();
      const current = target('wishlist', 0, 1);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowLeft'),
      ).toEqual(current);
    });

    it('does nothing right of Rejected', () => {
      const stages = boardStages();
      const current = target('rejected', 0, 1);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowRight'),
      ).toEqual(current);
    });
  });

  describe('Up and Down move inside the current stage', () => {
    it('moves down to the next slot of the stage', () => {
      const stages = boardStages();

      expect(
        getNextKeyboardTarget(
          stages,
          'applied',
          target('applied', 0, 3),
          'ArrowDown',
        ),
      ).toEqual(target('applied', 1, 3));
    });

    it('moves up to the previous slot of the stage', () => {
      const stages = boardStages();

      expect(
        getNextKeyboardTarget(
          stages,
          'applied',
          target('applied', 1, 3),
          'ArrowUp',
        ),
      ).toEqual(target('applied', 0, 3));
    });

    it('does nothing above the first slot', () => {
      const stages = boardStages();
      const current = target('applied', 0, 3);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowUp'),
      ).toEqual(current);
    });

    it('stays in the column at the last card instead of moving to another stage', () => {
      const stages = boardStages();
      const current = target('applied', 2, 3);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowDown'),
      ).toEqual(current);
    });

    it('reaches the end slot of another stage below its last card and stops there', () => {
      const stages = boardStages();
      const onLastCard = target('screening', 0, 2);
      const atEnd = getNextKeyboardTarget(
        stages,
        'applied',
        onLastCard,
        'ArrowDown',
      );

      expect(atEnd).toEqual(target('screening', 1, 2));
      expect(
        getNextKeyboardTarget(stages, 'applied', atEnd, 'ArrowDown'),
      ).toEqual(atEnd);
    });

    it('never moves an empty stage target', () => {
      const stages = boardStages();
      const current = target('interview', 0, 1);

      expect(
        getNextKeyboardTarget(stages, 'applied', current, 'ArrowDown'),
      ).toEqual(current);
    });
  });

  it.each<ArrowKey>(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])(
    'returns a target inside the board for %s',
    (key) => {
      const stages = boardStages();
      const next = getNextKeyboardTarget(
        stages,
        'applied',
        target('applied', 1, 3),
        key,
      );

      expect(next.index).toBeGreaterThanOrEqual(0);
      expect(next.index).toBeLessThan(next.total);
    },
  );
});
