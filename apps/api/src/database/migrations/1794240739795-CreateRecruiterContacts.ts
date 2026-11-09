import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the `recruiter_contacts` table: the recruiters and other contact persons of
 * an application. Check constraints reject a blank name and a profile link that is not
 * http(s). Contacts are deleted together with their application; the index on
 * `(application_id, created_at)` serves the contacts of one application in creation
 * order, their count and the cascade.
 */
export class CreateRecruiterContacts1794240739795 implements MigrationInterface {
  name = 'CreateRecruiterContacts1794240739795';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "recruiter_contacts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "application_id" uuid NOT NULL,
        "name" character varying(200) NOT NULL,
        "email" character varying(254),
        "phone" character varying(50),
        "profile_url" character varying(2048),
        "note" character varying(2000),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_recruiter_contacts_profile_url_http" CHECK ("profile_url" ~* '^https?://'),
        CONSTRAINT "CHK_recruiter_contacts_name_not_blank" CHECK (btrim("name") <> ''),
        CONSTRAINT "PK_recruiter_contacts" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_recruiter_contacts_application_id_created_at"
      ON "recruiter_contacts" ("application_id", "created_at")
    `);
    await queryRunner.query(`
      ALTER TABLE "recruiter_contacts"
      ADD CONSTRAINT "FK_recruiter_contacts_application_id" FOREIGN KEY ("application_id")
      REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "recruiter_contacts" DROP CONSTRAINT "FK_recruiter_contacts_application_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_recruiter_contacts_application_id_created_at"`,
    );
    await queryRunner.query(`DROP TABLE "recruiter_contacts"`);
  }
}
