/**
 * Dedicated PostgreSQL database of the e2e tests. Global setup creates it when it is
 * missing, and the tests truncate its tables, so it must never be a development database.
 */
export const E2E_POSTGRES_DB = 'job_tracker_e2e';

/**
 * Redis logical database of the e2e tests. The tests flush it, so development data in
 * database 0 on the same server stays untouched.
 */
export const E2E_REDIS_DB = 1;

/** Database that always exists on a PostgreSQL server; used to create the e2e database. */
export const POSTGRES_MAINTENANCE_DB = 'postgres';
