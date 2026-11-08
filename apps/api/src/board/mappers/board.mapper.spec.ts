import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  buildApplication,
} from '../../../test/builders/application.builder.js';
import { BoardCardDto } from '../dto/board-card.dto.js';
import { BoardColumnDto } from '../dto/board-column.dto.js';
import { BoardResponseDto } from '../dto/board-response.dto.js';
import { BoardMapper } from './board.mapper.js';

const NEXT_STEP_AT = new Date('2026-12-01T09:30:00.000Z');
const NEXT_STEP_LABEL = 'Technical interview';

describe('BoardMapper', () => {
  const mapper = new BoardMapper();

  describe('toCard', () => {
    it('returns a BoardCardDto', () => {
      const card = mapper.toCard(buildApplication());

      expect(card).toBeInstanceOf(BoardCardDto);
    });

    it('copies only the public card fields', () => {
      const application = buildApplication({
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: NEXT_STEP_LABEL,
        notes: 'Private note',
        boardOrder: 3,
      });

      const card = mapper.toCard(application);

      expect(Object.keys(card).toSorted()).toEqual([
        'company',
        'id',
        'nextStepAt',
        'nextStepLabel',
        'role',
      ]);
      expect(card).toEqual({
        id: APPLICATION_ID,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: NEXT_STEP_LABEL,
      });
    });

    it('keeps null next step fields', () => {
      const card = mapper.toCard(buildApplication());

      expect(card.nextStepAt).toBeNull();
      expect(card.nextStepLabel).toBeNull();
    });
  });

  describe('toColumn', () => {
    it('returns a BoardColumnDto with the status and the cards in the given order', () => {
      const first = buildApplication({ id: 'first-id' });
      const second = buildApplication({ id: 'second-id' });

      const column = mapper.toColumn(ApplicationStatus.OFFER, [first, second]);

      expect(column).toBeInstanceOf(BoardColumnDto);
      expect(column.status).toBe(ApplicationStatus.OFFER);
      expect(column.cards.map(({ id }) => id)).toEqual([
        'first-id',
        'second-id',
      ]);
    });

    it('returns an empty cards list for a column without applications', () => {
      const column = mapper.toColumn(ApplicationStatus.WISHLIST, []);

      expect(column.cards).toEqual([]);
    });
  });

  describe('toResponse', () => {
    it('wraps the columns into a BoardResponseDto', () => {
      const column = mapper.toColumn(ApplicationStatus.WISHLIST, []);

      const response = mapper.toResponse([column]);

      expect(response).toBeInstanceOf(BoardResponseDto);
      expect(response.columns).toEqual([column]);
    });
  });
});
