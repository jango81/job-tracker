import { SchemaMigrator } from '../utils/schema-migrator.js';

/** Every application table the migrations create, sorted by name. */
const APPLICATION_TABLES = [
  'applications',
  'recruiter_contacts',
  'sessions',
  'status_history',
  'users',
];

/** The migration that adds `applications.logo_key`. */
const LOGO_MIGRATION = 'AddApplicationLogo1798665090883';

/** The migration recorded before it. */
const PREVIOUS_MIGRATION = 'AddSessionPreviousRefreshTokenHash1798412472160';

/** Recorded by a reverted implementation; it has no source file. */
const ORPHAN_MIGRATION = 'AddApplicationLogoKey1798585272160';

/** The check the logo migration creates. */
const LOGO_CHECK = 'CHK_applications_logo_key_sha256';

/** A check name the sources do not know; it needs quoting. */
const LEFTOVER_CHECK = 'logo key "old" check';

/** A valid logo key: 64 lowercase hex characters. */
const LOGO_KEY =
  '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

/** SQLSTATE of a check constraint violation. */
const CHECK_VIOLATION = '23514';

/** Owner of the seeded application. */
const OWNER_ID = '00000000-0000-4000-8000-000000000001';

/** The `logo_key` column as the logo migration leaves it. */
const LOGO_COLUMN = { type: 'character(64)', nullable: true, default: null };

describe('database migrations (e2e)', () => {
  const migrator = new SchemaMigrator();

  beforeAll(async () => {
    await migrator.connect();
  });

  beforeEach(async () => {
    // A stored logo key would make the logo migration refuse to revert.
    await migrator.query('TRUNCATE "applications" CASCADE');
  });

  afterEach(async () => {
    // Leave the full schema behind for the other suites, also after a failed test.
    // A run killed before this hook can leave a wrong column type or an invalid logo key
    // that global setup cannot migrate: drop the e2e database then.
    await migrator.restore();
  });

  afterAll(async () => {
    await migrator.disconnect();
  });

  it('reverts every migration down to an empty schema', async () => {
    await migrator.revertAll();

    expect(await migrator.applicationTables()).toEqual([]);
  });

  it('applies every migration on an empty schema', async () => {
    await migrator.revertAll();

    await migrator.applyAll();

    expect(await migrator.applicationTables()).toEqual(APPLICATION_TABLES);
  });

  /** The definition of `applications.logo_key`, or `null` when there is no column. */
  async function readLogoColumn(): Promise<object | null> {
    const [column] = await migrator.query<object>(
      `SELECT format_type(a.atttypid, a.atttypmod) AS "type",
              NOT a.attnotnull AS "nullable",
              pg_get_expr(d.adbin, d.adrelid) AS "default"
       FROM pg_attribute a
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
       WHERE a.attrelid = 'applications'::regclass AND a.attname = 'logo_key'
         AND NOT a.attisdropped`,
    );
    return column ?? null;
  }

  /** Names of the check constraints that involve `logo_key`, sorted. */
  async function readLogoChecks(): Promise<string[]> {
    const rows = await migrator.query<{ name: string }>(
      `SELECT c.conname AS name FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.conrelid = 'applications'::regclass AND c.contype = 'c'
         AND a.attname = 'logo_key'
       ORDER BY c.conname`,
    );
    return rows.map((row) => row.name);
  }

  /** Inserts a user with one application, without a logo. */
  async function insertApplication(): Promise<void> {
    await migrator.query(
      `INSERT INTO users (id, email, password_hash) VALUES ($1, 'owner@example.com', 'hash')`,
      [OWNER_ID],
    );
    await migrator.query(
      `INSERT INTO applications (user_id, company, role, position)
       VALUES ($1, 'Acme Corp', 'Backend Developer', 0)`,
      [OWNER_ID],
    );
  }

  async function setLogoKey(value: string | null): Promise<void> {
    await migrator.query('UPDATE applications SET logo_key = $1', [value]);
  }

  async function readLogoKeys(): Promise<(string | null)[]> {
    const rows = await migrator.query<{ logoKey: string | null }>(
      'SELECT logo_key AS "logoKey" FROM applications',
    );
    return rows.map((row) => row.logoKey);
  }

  /** Adds a column, a check on it and the orphan row to the schema before the migration. */
  async function leaveLeftovers(
    columnDefinition: string,
    checkExpression: string,
  ): Promise<void> {
    await migrator.revertThrough(LOGO_MIGRATION);
    await migrator.query(
      `ALTER TABLE applications ADD COLUMN logo_key ${columnDefinition}`,
    );
    await migrator.query(
      `ALTER TABLE applications ADD CONSTRAINT "${LEFTOVER_CHECK.replaceAll('"', '""')}"
       CHECK (${checkExpression})`,
    );
    await migrator.query(
      'INSERT INTO migrations ("timestamp", "name") VALUES ($1, $2)',
      [1798585272160, ORPHAN_MIGRATION],
    );
  }

  describe('AddApplicationLogo on a fresh database', () => {
    it('adds a nullable character(64) column with the named check', async () => {
      expect(await readLogoColumn()).toEqual(LOGO_COLUMN);
      expect(await readLogoChecks()).toEqual([LOGO_CHECK]);
    });

    it.each([
      ['a lowercase SHA-256 hex digest', LOGO_KEY],
      ['null', null],
    ])('accepts %s', async (_description, value) => {
      await insertApplication();

      await setLogoKey(value);

      expect(await readLogoKeys()).toEqual([value]);
    });

    it.each([
      ['uppercase hex', LOGO_KEY.toUpperCase()],
      ['a shorter value', LOGO_KEY.slice(1)],
      ['a non-hex character', `g${LOGO_KEY.slice(1)}`],
    ])('rejects %s', async (_description, value) => {
      await insertApplication();

      const update = setLogoKey(value);

      await expect(update).rejects.toMatchObject({
        driverError: { code: CHECK_VIOLATION, constraint: LOGO_CHECK },
      });
    });

    it('removes the column and the check on revert', async () => {
      await migrator.revertThrough(LOGO_MIGRATION);

      expect(await readLogoColumn()).toBeNull();
      expect(await readLogoChecks()).toEqual([]);
    });

    it('refuses to revert while a logo key is set, changing nothing', async () => {
      await insertApplication();
      await setLogoKey(LOGO_KEY);

      const revert = migrator.revertThrough(LOGO_MIGRATION);

      await expect(revert).rejects.toThrow(
        'Cannot revert: some applications have a "logo_key"',
      );
      expect(await readLogoColumn()).toEqual(LOGO_COLUMN);
      expect(await readLogoChecks()).toEqual([LOGO_CHECK]);
      expect(await readLogoKeys()).toEqual([LOGO_KEY]);
      expect(await migrator.appliedMigrationNames()).toContain(LOGO_MIGRATION);
    });
  });

  describe('AddApplicationLogo on the leftovers of a reverted implementation', () => {
    const hexCheck = `logo_key ~ '^[0-9a-f]{64}$'`;

    it('cannot be reverted past the orphan row before the migration', async () => {
      await leaveLeftovers('character(64)', hexCheck);

      const revert = migrator.revertLast();

      await expect(revert).rejects.toThrow(ORPHAN_MIGRATION);
    });

    it.each(['each', 'all'] as const)(
      'ends with the fresh schema, keeps the value and drops the orphan row (transaction %s)',
      async (transaction) => {
        await leaveLeftovers('character(64)', hexCheck);
        await insertApplication();
        await setLogoKey(LOGO_KEY);

        await migrator.applyAll(transaction);

        expect(await readLogoColumn()).toEqual(LOGO_COLUMN);
        expect(await readLogoChecks()).toEqual([LOGO_CHECK]);
        expect(await readLogoKeys()).toEqual([LOGO_KEY]);
        const applied = await migrator.appliedMigrationNames();
        expect(applied).toContain(LOGO_MIGRATION);
        expect(applied).not.toContain(ORPHAN_MIGRATION);
      },
    );

    it.each(['each', 'all'] as const)(
      'reverts the logo migration and then the one before it (transaction %s)',
      async (transaction) => {
        await leaveLeftovers('character(64)', hexCheck);
        await migrator.applyAll(transaction);

        await migrator.revertThrough(LOGO_MIGRATION);

        expect(await readLogoColumn()).toBeNull();
        const applied = await migrator.appliedMigrationNames();
        expect(applied.at(-1)).toBe(PREVIOUS_MIGRATION);
        expect(applied).not.toContain(ORPHAN_MIGRATION);

        await migrator.revertThrough(PREVIOUS_MIGRATION);

        expect(await migrator.appliedMigrationNames()).not.toContain(
          PREVIOUS_MIGRATION,
        );
      },
    );

    it('fails on a value the new check rejects and changes nothing', async () => {
      const invalidKey = LOGO_KEY.toUpperCase();
      await leaveLeftovers('character(64)', `logo_key ~* '^[0-9a-f]{64}$'`);
      await insertApplication();
      await setLogoKey(invalidKey);

      const run = migrator.applyAll();

      await expect(run).rejects.toMatchObject({
        driverError: { code: CHECK_VIOLATION, constraint: LOGO_CHECK },
      });
      expect(await readLogoChecks()).toEqual([LEFTOVER_CHECK]);
      expect(await readLogoKeys()).toEqual([invalidKey]);
      const applied = await migrator.appliedMigrationNames();
      expect(applied).toContain(ORPHAN_MIGRATION);
      expect(applied).not.toContain(LOGO_MIGRATION);
    });

    it.each([
      ['another type', 'text', { type: 'text', nullable: true, default: null }],
      [
        'another length',
        'character(32)',
        { type: 'character(32)', nullable: true, default: null },
      ],
      [
        'NOT NULL',
        'character(64) NOT NULL',
        { type: 'character(64)', nullable: false, default: null },
      ],
      [
        'a default',
        `character(64) DEFAULT '${LOGO_KEY}'`,
        {
          type: 'character(64)',
          nullable: true,
          default: `'${LOGO_KEY}'::bpchar`,
        },
      ],
    ])(
      'fails on a column with %s and changes nothing',
      async (_description, definition, column) => {
        await leaveLeftovers(definition, 'logo_key IS NOT NULL');

        const run = migrator.applyAll();

        await expect(run).rejects.toThrow(
          'is not a nullable character(64) without a default',
        );
        expect(await readLogoColumn()).toEqual(column);
        expect(await readLogoChecks()).toEqual([LEFTOVER_CHECK]);
        const applied = await migrator.appliedMigrationNames();
        expect(applied).toContain(ORPHAN_MIGRATION);
        expect(applied).not.toContain(LOGO_MIGRATION);
      },
    );

    it('keeps a check that covers logo_key and another column', async () => {
      await leaveLeftovers('character(64)', hexCheck);
      await migrator.query(
        `ALTER TABLE applications ADD CONSTRAINT "logo_and_company"
         CHECK (logo_key IS NULL OR company <> '')`,
      );

      await migrator.applyAll();

      expect(await readLogoChecks()).toEqual([LOGO_CHECK, 'logo_and_company']);
    });
  });
});
