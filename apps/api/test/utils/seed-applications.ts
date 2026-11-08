import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { Application } from '@/applications/entities/application.entity.js';
import { buildApplication } from '../builders/application.builder.js';

/** `updated_at` of every seeded card: long ago, so any later write is detectable. */
export const SEEDED_UPDATED_AT = new Date('2026-01-01T00:00:00.000Z');

/**
 * Seeds and reads board columns directly in the database, with explicit `board_order`
 * values, bypassing the application services. Cards are labelled by their company name.
 */
export class ApplicationSeeder {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Inserts one column: the cards get positions `0..n-1` in the order of `companies`
   * and `updated_at = SEEDED_UPDATED_AT`.
   *
   * @param userId - Owner of the cards; the user must exist.
   * @param status - The column.
   * @param companies - Company names, top to bottom.
   * @returns The inserted cards, in the same order.
   */
  async seedColumn(
    userId: string,
    status: ApplicationStatus,
    companies: readonly string[],
  ): Promise<Application[]> {
    const cards = companies.map((company, boardOrder) =>
      buildApplication({
        id: randomUUID(),
        userId,
        status,
        company,
        boardOrder,
        updatedAt: SEEDED_UPDATED_AT,
      }),
    );
    if (cards.length > 0) {
      await this.dataSource.getRepository(Application).insert(cards);
    }
    return cards;
  }

  /**
   * Reads one column in position order.
   *
   * @returns Entries `<company>@<position>`, for example `['B@0', 'C@1', 'A@2']`, so a
   *   test compares order and positions with one literal.
   */
  async readColumn(
    userId: string,
    status: ApplicationStatus,
  ): Promise<string[]> {
    const cards = await this.dataSource.getRepository(Application).find({
      where: { userId, status },
      order: { boardOrder: 'ASC' },
    });
    return cards.map((card) => `${card.company}@${card.boardOrder}`);
  }

  /**
   * Reads `updated_at` of the card with the given company name.
   *
   * @throws Error when the user has no such card.
   */
  async readUpdatedAt(userId: string, company: string): Promise<Date> {
    const card = await this.dataSource
      .getRepository(Application)
      .findOneByOrFail({ userId, company });
    return card.updatedAt;
  }
}
