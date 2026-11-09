import { SchemaMigrator } from '../utils/schema-migrator.js';

/** Every application table the migrations create, sorted by name. */
const APPLICATION_TABLES = [
  'applications',
  'recruiter_contacts',
  'sessions',
  'status_history',
  'users',
];

describe('database migrations (e2e)', () => {
  const migrator = new SchemaMigrator();

  beforeAll(async () => {
    await migrator.connect();
  });

  afterEach(async () => {
    // Leave the full schema behind for the other suites.
    await migrator.applyAll();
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
});
