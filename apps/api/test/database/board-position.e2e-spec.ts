import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { BoardPositionService } from '@/board/board-position.service.js';
import type { CardPlacement } from '@/board/interfaces/card-placement.interface.js';
import { User } from '@/users/entities/user.entity.js';
import { OTHER_USER_ID } from '../builders/application.builder.js';
import {
  USER_EMAIL,
  USER_ID,
  USER_PASSWORD_HASH,
} from '../builders/user.builder.js';
import { createTestApp } from '../utils/create-test-app.js';
import {
  ApplicationSeeder,
  SEEDED_UPDATED_AT,
} from '../utils/seed-applications.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';

const OTHER_USER_EMAIL = 'other.user@example.com';

/** A position far past the end of any seeded column. */
const POSITION_PAST_THE_END = 99;

describe('BoardPositionService.moveCard (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let dataSource: DataSource;
  let service: BoardPositionService;
  let seeder: ApplicationSeeder;

  /** Moves a card of the default test user inside a transaction, like the move service. */
  const moveCard = (
    card: Parameters<BoardPositionService['moveCard']>[2],
    targetStatus: ApplicationStatus,
    position: number,
  ): Promise<CardPlacement> =>
    dataSource.transaction((manager) =>
      service.moveCard(manager, USER_ID, card, targetStatus, position),
    );

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    dataSource = app.get(DataSource);
    service = app.get(BoardPositionService);
    seeder = new ApplicationSeeder(dataSource);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    await dataSource.getRepository(User).insert([
      { id: USER_ID, email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH },
      {
        id: OTHER_USER_ID,
        email: OTHER_USER_EMAIL,
        passwordHash: USER_PASSWORD_HASH,
      },
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('inside one column', () => {
    let column: Application[];

    beforeEach(async () => {
      column = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
        'C',
        'D',
      ]);
    });

    it('moves a card down and shifts the cards it passes up', async () => {
      await moveCard(column[0], ApplicationStatus.APPLIED, 2);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['B@0', 'C@1', 'A@2', 'D@3']);
    });

    it('moves a card up and shifts the cards it passes down', async () => {
      await moveCard(column[3], ApplicationStatus.APPLIED, 1);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'D@1', 'B@2', 'C@3']);
    });

    it('moves a card to the first position', async () => {
      await moveCard(column[2], ApplicationStatus.APPLIED, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['C@0', 'A@1', 'B@2', 'D@3']);
    });

    it('moves a card to the last position', async () => {
      await moveCard(column[1], ApplicationStatus.APPLIED, 3);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'C@1', 'D@2', 'B@3']);
    });

    it('swaps two adjacent cards', async () => {
      await moveCard(column[1], ApplicationStatus.APPLIED, 2);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'C@1', 'B@2', 'D@3']);
    });

    it('places the card last when the position is greater than the column size', async () => {
      await moveCard(
        column[0],
        ApplicationStatus.APPLIED,
        POSITION_PAST_THE_END,
      );

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['B@0', 'C@1', 'D@2', 'A@3']);
    });

    it('returns the final placement of a card moved down', async () => {
      const placement = await moveCard(column[0], ApplicationStatus.APPLIED, 2);

      expect(placement).toEqual({
        status: ApplicationStatus.APPLIED,
        position: 2,
      });
    });

    it('returns the clamped position when the requested one is past the end', async () => {
      const placement = await moveCard(
        column[0],
        ApplicationStatus.APPLIED,
        POSITION_PAST_THE_END,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.APPLIED,
        position: 3,
      });
    });

    it('keeps updated_at of the cards it shifts', async () => {
      await moveCard(column[0], ApplicationStatus.APPLIED, 2);

      await expect(seeder.readUpdatedAt(USER_ID, 'B')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
      await expect(seeder.readUpdatedAt(USER_ID, 'C')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
    });

    it('advances updated_at of the moved card', async () => {
      await moveCard(column[0], ApplicationStatus.APPLIED, 2);

      const movedUpdatedAt = await seeder.readUpdatedAt(USER_ID, 'A');
      expect(movedUpdatedAt.getTime()).toBeGreaterThan(
        SEEDED_UPDATED_AT.getTime(),
      );
    });

    it('keeps updated_at of the cards outside the moved range', async () => {
      await moveCard(column[0], ApplicationStatus.APPLIED, 2);

      await expect(seeder.readUpdatedAt(USER_ID, 'D')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
    });

    it('writes nothing when the card is moved to the position it already has', async () => {
      await moveCard(column[1], ApplicationStatus.APPLIED, 1);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'B@1', 'C@2', 'D@3']);
      await expect(seeder.readUpdatedAt(USER_ID, 'B')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
    });

    it('writes nothing when the last card is moved past the end', async () => {
      await moveCard(
        column[3],
        ApplicationStatus.APPLIED,
        POSITION_PAST_THE_END,
      );

      await expect(seeder.readUpdatedAt(USER_ID, 'D')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
    });

    it('returns the current placement when nothing changes', async () => {
      const placement = await moveCard(column[1], ApplicationStatus.APPLIED, 1);

      expect(placement).toEqual({
        status: ApplicationStatus.APPLIED,
        position: 1,
      });
    });
  });

  describe('to another column', () => {
    let source: Application[];

    beforeEach(async () => {
      source = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(USER_ID, ApplicationStatus.INTERVIEW, [
        'X',
        'Y',
        'Z',
      ]);
    });

    it('inserts the card at the start of the target column', async () => {
      await moveCard(source[1], ApplicationStatus.INTERVIEW, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.INTERVIEW),
      ).resolves.toEqual(['B@0', 'X@1', 'Y@2', 'Z@3']);
    });

    it('inserts the card in the middle of the target column', async () => {
      await moveCard(source[1], ApplicationStatus.INTERVIEW, 1);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.INTERVIEW),
      ).resolves.toEqual(['X@0', 'B@1', 'Y@2', 'Z@3']);
    });

    it('appends the card at the end of the target column', async () => {
      await moveCard(source[1], ApplicationStatus.INTERVIEW, 3);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.INTERVIEW),
      ).resolves.toEqual(['X@0', 'Y@1', 'Z@2', 'B@3']);
    });

    it('appends the card when the position is greater than the target column size', async () => {
      await moveCard(
        source[1],
        ApplicationStatus.INTERVIEW,
        POSITION_PAST_THE_END,
      );

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.INTERVIEW),
      ).resolves.toEqual(['X@0', 'Y@1', 'Z@2', 'B@3']);
    });

    it('returns the clamped placement when the position is past the end of the target column', async () => {
      const placement = await moveCard(
        source[1],
        ApplicationStatus.INTERVIEW,
        POSITION_PAST_THE_END,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.INTERVIEW,
        position: 3,
      });
    });

    it('closes the gap in the source column when a middle card leaves', async () => {
      await moveCard(source[1], ApplicationStatus.INTERVIEW, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'C@1']);
    });

    it('closes the gap in the source column when the first card leaves', async () => {
      await moveCard(source[0], ApplicationStatus.INTERVIEW, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['B@0', 'C@1']);
    });

    it('moves the card into an empty column', async () => {
      await moveCard(source[1], ApplicationStatus.OFFER, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.OFFER),
      ).resolves.toEqual(['B@0']);
    });

    it('places the card at position 0 when the position is greater than the size of an empty column', async () => {
      const placement = await moveCard(
        source[1],
        ApplicationStatus.OFFER,
        POSITION_PAST_THE_END,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.OFFER,
        position: 0,
      });
    });

    it('leaves the source column empty when its only card leaves', async () => {
      const [onlyCard] = await seeder.seedColumn(
        USER_ID,
        ApplicationStatus.SCREENING,
        ['S'],
      );

      await moveCard(onlyCard, ApplicationStatus.INTERVIEW, 0);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.SCREENING),
      ).resolves.toEqual([]);
    });

    it('keeps updated_at of the cards it shifts in both columns', async () => {
      await moveCard(source[0], ApplicationStatus.INTERVIEW, 1);

      await expect(seeder.readUpdatedAt(USER_ID, 'B')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
      await expect(seeder.readUpdatedAt(USER_ID, 'Y')).resolves.toEqual(
        SEEDED_UPDATED_AT,
      );
    });

    it('advances updated_at of the moved card', async () => {
      await moveCard(source[0], ApplicationStatus.INTERVIEW, 1);

      const movedUpdatedAt = await seeder.readUpdatedAt(USER_ID, 'A');
      expect(movedUpdatedAt.getTime()).toBeGreaterThan(
        SEEDED_UPDATED_AT.getTime(),
      );
    });

    it('returns the final placement of the moved card', async () => {
      const placement = await moveCard(
        source[0],
        ApplicationStatus.INTERVIEW,
        1,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.INTERVIEW,
        position: 1,
      });
    });
  });

  describe('with another user on the board', () => {
    it('leaves the columns of another user untouched', async () => {
      const own = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
      ]);
      await seeder.seedColumn(OTHER_USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(OTHER_USER_ID, ApplicationStatus.INTERVIEW, [
        'X',
        'Y',
      ]);

      await moveCard(own[0], ApplicationStatus.INTERVIEW, 0);

      await expect(
        seeder.readColumn(OTHER_USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'B@1', 'C@2']);
      await expect(
        seeder.readColumn(OTHER_USER_ID, ApplicationStatus.INTERVIEW),
      ).resolves.toEqual(['X@0', 'Y@1']);
    });

    it('leaves the positions and updated_at of another user untouched when a card moves inside the same column', async () => {
      const own = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(OTHER_USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
        'C',
      ]);

      await moveCard(own[0], ApplicationStatus.APPLIED, 2);

      await expect(
        seeder.readColumn(USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['B@0', 'C@1', 'A@2']);
      await expect(
        seeder.readColumn(OTHER_USER_ID, ApplicationStatus.APPLIED),
      ).resolves.toEqual(['A@0', 'B@1', 'C@2']);
      await expect(
        Promise.all([
          seeder.readUpdatedAt(OTHER_USER_ID, 'A'),
          seeder.readUpdatedAt(OTHER_USER_ID, 'B'),
          seeder.readUpdatedAt(OTHER_USER_ID, 'C'),
        ]),
      ).resolves.toEqual([
        SEEDED_UPDATED_AT,
        SEEDED_UPDATED_AT,
        SEEDED_UPDATED_AT,
      ]);
    });

    it('does not count the cards of another user when it clamps the position inside the same column', async () => {
      const own = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
        'B',
      ]);
      await seeder.seedColumn(OTHER_USER_ID, ApplicationStatus.APPLIED, [
        'X',
        'Y',
        'Z',
      ]);

      const placement = await moveCard(
        own[0],
        ApplicationStatus.APPLIED,
        POSITION_PAST_THE_END,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.APPLIED,
        position: 1,
      });
    });

    it('does not count the cards of another user when it clamps the position', async () => {
      const own = await seeder.seedColumn(USER_ID, ApplicationStatus.APPLIED, [
        'A',
      ]);
      await seeder.seedColumn(OTHER_USER_ID, ApplicationStatus.INTERVIEW, [
        'X',
        'Y',
        'Z',
      ]);

      const placement = await moveCard(
        own[0],
        ApplicationStatus.INTERVIEW,
        POSITION_PAST_THE_END,
      );

      expect(placement).toEqual({
        status: ApplicationStatus.INTERVIEW,
        position: 0,
      });
    });
  });
});
