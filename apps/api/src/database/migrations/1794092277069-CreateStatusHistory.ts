import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the `status_history` table: one row per status change of an application,
 * with `from_status` empty for the entry written on creation. It reuses the
 * `application_status` enum type of `CreateApplications`, so it neither creates nor
 * drops the type. Entries are deleted together with their application; the index on
 * `(application_id, changed_at)` serves the chronological history and the cascade.
 */
export class CreateStatusHistory1794092277069 implements MigrationInterface {
  name = 'CreateStatusHistory1794092277069';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "application_id" uuid NOT NULL,
        "from_status" "public"."application_status",
        "to_status" "public"."application_status" NOT NULL,
        "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_status_history" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_status_history_application_id_changed_at"
      ON "status_history" ("application_id", "changed_at")
    `);
    await queryRunner.query(`
      ALTER TABLE "status_history"
      ADD CONSTRAINT "FK_status_history_application_id" FOREIGN KEY ("application_id")
      REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "FK_status_history_application_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_status_history_application_id_changed_at"`,
    );
    await queryRunner.query(`DROP TABLE "status_history"`);
  }
}
