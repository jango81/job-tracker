import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ID,
  APPLICATION_ROLE,
  buildApplication,
} from '../../../test/builders/application.builder.js';
import {
  buildLogoUrlBuilder,
  buildLogoUrlBuilderWithStorageOff,
  LOGO_KEY,
  LOGO_PUBLIC_URL,
} from '../../../test/builders/logo.builder.js';
import { BoardCardDto } from '../dto/board-card.dto.js';
import { BoardColumnDto } from '../dto/board-column.dto.js';
import { BoardResponseDto } from '../dto/board-response.dto.js';
import { BoardMapper } from './board.mapper.js';

const NEXT_STEP_AT = new Date('2026-12-01T09:30:00.000Z');
const NEXT_STEP_LABEL = 'Technical interview';
/** Contact count of the card in the field mapping test. */
const CONTACT_COUNT = 3;
/** Contact count of a card in the logo tests, where the count does not matter. */
const NO_CONTACT_COUNT = 0;
/** No contact counts: every card has none. */
const NO_CONTACTS: ReadonlyMap<string, number> = new Map();

describe('BoardMapper', () => {
  const mapper = new BoardMapper(buildLogoUrlBuilder());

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
      });

      const card = mapper.toCard(application, CONTACT_COUNT);

      expect(Object.keys(card).toSorted()).toEqual([
        'company',
        'contactCount',
        'id',
        'logoUrl',
        'nextStepAt',
        'nextStepLabel',
        'role',
      ]);
      expect(card).toEqual({
        id: APPLICATION_ID,
        company: APPLICATION_COMPANY,
        role: APPLICATION_ROLE,
        logoUrl: null,
        nextStepAt: NEXT_STEP_AT,
        nextStepLabel: NEXT_STEP_LABEL,
        contactCount: CONTACT_COUNT,
      });
    });

    it('returns the public address of the stored logo key', () => {
      const card = mapper.toCard(
        buildApplication({ logoKey: LOGO_KEY }),
        NO_CONTACT_COUNT,
      );

      expect(card.logoUrl).toBe(`${LOGO_PUBLIC_URL}/${LOGO_KEY}.webp`);
    });

    it('returns null logoUrl for a card without a logo key', () => {
      const card = mapper.toCard(
        buildApplication({ logoKey: null }),
        NO_CONTACT_COUNT,
      );

      expect(card.logoUrl).toBeNull();
    });

    it('returns null logoUrl for a stored logo key while storage is off', () => {
      const offMapper = new BoardMapper(buildLogoUrlBuilderWithStorageOff());

      const card = offMapper.toCard(
        buildApplication({ logoKey: LOGO_KEY }),
        NO_CONTACT_COUNT,
      );

      expect(card.logoUrl).toBeNull();
    });

    it('never exposes the logo key as its own field', () => {
      const card = mapper.toCard(
        buildApplication({ logoKey: LOGO_KEY }),
        NO_CONTACT_COUNT,
      );

      expect(card).not.toHaveProperty('logoKey');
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
