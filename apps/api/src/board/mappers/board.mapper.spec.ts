import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  buildApplication,
  LOGO_KEY,
} from '../../../test/builders/application.builder.js';
import { BoardCardDto } from '../dto/board-card.dto.js';
import { BoardColumnDto } from '../dto/board-column.dto.js';
import { BoardResponseDto } from '../dto/board-response.dto.js';
import { BoardMapper } from './board.mapper.js';

const NEXT_STEP_AT = new Date('2026-12-01T09:30:00.000Z');
const NEXT_STEP_LABEL = 'Technical interview';
/** Contact count of the card in the field mapping test. */
const CONTACT_COUNT = 3;
/** No contact counts: every card has none. */
const NO_CONTACTS: ReadonlyMap<string, number> = new Map();

describe('BoardMapper', () => {
  const mapper = new BoardMapper();

  describe('toCard', () => {
    it('returns a BoardCardDto', () => {
      const card = mapper.toCard(buildApplication(), 0);

      expect(card).toBeInstanceOf(BoardCardDto);
    });

    it('copies only the public card fields', () => {
      const application = buildApplication({
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: NEXT_STEP_LABEL,
        notes: 'Private note',
        position: 3,
        logoKey: LOGO_KEY,
      });

      const card = mapper.toCard(application, CONTACT_COUNT);

      expect(Object.keys(card).toSorted()).toEqual([
        'company',
        'contactCount',
        'id',
        'logoKey',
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
        logoKey: LOGO_KEY,
        contactCount: CONTACT_COUNT,
      });
    });

    it('keeps null next step fields', () => {
      const card = mapper.toCard(buildApplication(), 0);

      expect(card.nextStepAt).toBeNull();
      expect(card.nextStepLabel).toBeNull();
    });
  });

  describe('toColumn', () => {
    it('returns a BoardColumnDto with the status and the cards in the given order', () => {
      const first = buildApplication({ id: 'first-id' });
      const second = buildApplication({ id: 'second-id' });

      const column = mapper.toColumn(
        ApplicationStatus.OFFER,
        [first, second],
        NO_CONTACTS,
      );

      expect(column).toBeInstanceOf(BoardColumnDto);
      expect(column.status).toBe(ApplicationStatus.OFFER);
      expect(column.cards.map(({ id }) => id)).toEqual([
        'first-id',
        'second-id',
      ]);
    });

    it('returns an empty cards list for a column without applications', () => {
      const column = mapper.toColumn(
        ApplicationStatus.WISHLIST,
        [],
        NO_CONTACTS,
      );

      expect(column.cards).toEqual([]);
    });

    it('gives every card the contact count of its application', () => {
      const first = buildApplication({ id: 'first-id' });
      const second = buildApplication({ id: 'second-id' });
      const counts = new Map([
        ['first-id', 2],
        ['second-id', 5],
      ]);

      const column = mapper.toColumn(
        ApplicationStatus.OFFER,
        [first, second],
        counts,
      );

      expect(column.cards.map(({ contactCount }) => contactCount)).toEqual([
        2, 5,
      ]);
    });

    it('gives 0 to a card whose application has no contact count', () => {
      const column = mapper.toColumn(
        ApplicationStatus.OFFER,
        [buildApplication({ id: 'no-contacts' })],
        new Map([['other-id', 4]]),
      );

      expect(column.cards[0].contactCount).toBe(0);
    });
  });

  describe('toResponse', () => {
    it('wraps the columns into a BoardResponseDto', () => {
      const column = mapper.toColumn(
        ApplicationStatus.WISHLIST,
        [],
        NO_CONTACTS,
      );

      const response = mapper.toResponse([column]);

      expect(response).toBeInstanceOf(BoardResponseDto);
      expect(response.columns).toEqual([column]);
    });
  });
});
