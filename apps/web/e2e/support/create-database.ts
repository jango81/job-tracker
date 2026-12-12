import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { assertLocalInfra, connection, E2E_POSTGRES_DB } from './e2e-env.ts';

// Started by the api webServer of playwright.config.ts before the migrations run. The
// TypeORM CLI cannot create a database, so this script creates the e2e database when it
// is missing. Only the fixed e2e name is accepted; nothing else is ever created here.

/** A database name that is safe to put into `CREATE DATABASE` after quoting. */
const SAFE_DATABASE_NAME = /^[a-z_][a-z0-9_]*$/;

/** The compiled api entry point; it must exist before the e2e stack can start. */
const API_ENTRY_POINT = new URL('../../../api/dist/main.js', import.meta.url);

/** PostgreSQL database that always exists; the server is asked from there. */
const MAINTENANCE_DATABASE = 'postgres';

async function createDatabaseIfMissing(name: string): Promise<void> {
  const client = new pg.Client({
    host: connection.POSTGRES_HOST,
    port: Number(connection.POSTGRES_PORT),
    user: connection.POSTGRES_USER,
    password: connection.POSTGRES_PASSWORD,
    database: MAINTENANCE_DATABASE,
  });
  await client.connect();
  try {
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    if ((existing.rowCount ?? 0) === 0) {
      await client.query(`CREATE DATABASE "${name}"`);
      console.log(`created database ${name}`);
    }
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  if (!existsSync(API_ENTRY_POINT)) {
    throw new Error(
      `Run pnpm build first: ${fileURLToPath(API_ENTRY_POINT)} is missing`,
    );
  }
  assertLocalInfra();
  if (!SAFE_DATABASE_NAME.test(E2E_POSTGRES_DB)) {
    throw new Error(
      `Refusing to create database "${E2E_POSTGRES_DB}": the name is not a plain identifier`,
    );
  }
  await createDatabaseIfMissing(E2E_POSTGRES_DB);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
