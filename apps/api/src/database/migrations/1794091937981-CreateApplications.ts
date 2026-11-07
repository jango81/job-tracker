import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the `application_status` enum and the `applications` table: one row per job
 * application (kanban card). A card's position is unique per user and column through a
 * deferrable unique constraint, whose index leading with `user_id` also serves the
 * board query and the cascade from `users`. Check constraints reject a negative
 * `board_order`, a blank company or role, and a vacancy link that is not http(s).
 */
export class CreateApplications1794091937981 implements MigrationInterface {
  name = 'CreateApplications1794091937981';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."application_status" AS ENUM(
        'wishlist',
        'applied',
        'screening',
        'interview',
        'offer',
        'rejected'
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "applications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "company" character varying(200) NOT NULL,
        "role" character varying(200) NOT NULL,
        "vacancy_url" character varying(2048),
        "status" "public"."application_status" NOT NULL DEFAULT 'wishlist',
        "board_order" integer NOT NULL,
        "notes" character varying(10000),
        "next_step_at" TIMESTAMP WITH TIME ZONE,
        "next_step_label" character varying(200),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_applications_user_status_board_order"
          UNIQUE ("user_id", "status", "board_order") DEFERRABLE INITIALLY IMMEDIATE,
        CONSTRAINT "CHK_applications_vacancy_url_http" CHECK ("vacancy_url" ~* '^https?://'),
        CONSTRAINT "CHK_applications_role_not_blank" CHECK (btrim("role") <> ''),
        CONSTRAINT "CHK_applications_company_not_blank" CHECK (btrim("company") <> ''),
        CONSTRAINT "CHK_applications_board_order_non_negative" CHECK ("board_order" >= 0),
        CONSTRAINT "PK_applications" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      ADD CONSTRAINT "FK_applications_user_id" FOREIGN KEY ("user_id")
      REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_applications_user_id"`,
    );
    await queryRunner.query(`DROP TABLE "applications"`);
    await queryRunner.query(`DROP TYPE "public"."application_status"`);
  }
}
