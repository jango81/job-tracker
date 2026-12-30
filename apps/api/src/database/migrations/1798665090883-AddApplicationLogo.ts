import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The column definition found in the catalog. */
interface LogoKeyColumn {
  type: string;
  notNull: boolean;
  hasDefault: boolean;
}

/**
 * Adds `applications.logo_key`: the SHA-256 hex of the stored company logo, `null` when
 * there is none.
 *
 * Some databases still hold what a reverted implementation left behind: the column, a
 * hex check under a name the sources do not know, and a row in `migrations` without a
 * source file. So `up` accepts an existing nullable `character(64)` column and keeps its
 * values, replaces every check that covers only this column (found in `pg_constraint`,
 * since the name is unknown) and removes the orphan row, which would otherwise make a
 * later revert fail on a migration that cannot be found. Another column definition, or
 * a value the new check rejects, fails the migration and its transaction changes nothing.
 *
 * `down` refuses while any logo is set, so data is never dropped silently. It does not
 * restore the orphan row.
 */
export class AddApplicationLogo1798665090883 implements MigrationInterface {
  name = 'AddApplicationLogo1798665090883';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" ADD COLUMN IF NOT EXISTS "logo_key" character(64)`,
    );
    const [column]: LogoKeyColumn[] = await queryRunner.query(
      `SELECT format_type("atttypid", "atttypmod") AS "type", "attnotnull" AS "notNull", "atthasdef" AS "hasDefault"
       FROM "pg_attribute"
       WHERE "attrelid" = '"applications"'::regclass AND "attname" = 'logo_key' AND NOT "attisdropped"`,
    );
    if (
      column.type !== 'character(64)' ||
      column.notNull ||
      column.hasDefault
    ) {
      throw new Error(
        `Column "applications"."logo_key" already exists but is not a nullable character(64) without a default (type ${column.type}, not null: ${column.notNull}, default: ${column.hasDefault}). Fix it by hand, then run the migration again.`,
      );
    }
    await queryRunner.query(
      `DO $$
       DECLARE
         check_name name;
       BEGIN
         FOR check_name IN
           SELECT c."conname"
           FROM "pg_constraint" c
           JOIN "pg_attribute" a ON a."attrelid" = c."conrelid" AND c."conkey" = ARRAY[a."attnum"]
           WHERE c."conrelid" = '"applications"'::regclass AND c."contype" = 'c' AND a."attname" = 'logo_key'
         LOOP
           EXECUTE format('ALTER TABLE "applications" DROP CONSTRAINT %I', check_name);
         END LOOP;
       END
       $$`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_logo_key_sha256" CHECK ("logo_key" ~ '^[0-9a-f]{64}$')`,
    );
    await queryRunner.query(
      `DELETE FROM "migrations" WHERE "name" = 'AddApplicationLogoKey1798585272160'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // No logo may be written between the check below and the drop of the column.
    await queryRunner.query(
      `LOCK TABLE "applications" IN ACCESS EXCLUSIVE MODE`,
    );
    const [{ inUse }]: { inUse: boolean }[] = await queryRunner.query(
      `SELECT EXISTS (SELECT 1 FROM "applications" WHERE "logo_key" IS NOT NULL) AS "inUse"`,
    );
    if (inUse) {
      throw new Error(
        'Cannot revert: some applications have a "logo_key". Set them to NULL first if the logos may be lost.',
      );
    }
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_logo_key_sha256"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP COLUMN "logo_key"`,
    );
  }
}
