import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `applications.logo_key`: the SHA-256 hex of the stored company logo, 64 lowercase
 * characters. The column is nullable with no default, so existing applications keep `null`
 * and the previous API version keeps working during a deploy. The check rejects any other
 * value. No index, because nothing filters by the key.
 */
export class AddApplicationLogoKey1798585272160 implements MigrationInterface {
  name = 'AddApplicationLogoKey1798585272160';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" ADD "logo_key" character(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_logo_key_sha256" CHECK ("logo_key" ~ '^[0-9a-f]{64}$')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_logo_key_sha256"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP COLUMN "logo_key"`,
    );
  }
}
