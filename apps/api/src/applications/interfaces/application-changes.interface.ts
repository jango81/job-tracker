import type { Application } from '../entities/application.entity.js';

/**
 * Column values of a partial application update: only the fields a client may edit
 * directly, plus `logoKey`, which the service clears when the logo must go (a `null`
 * `logoUrl`, or a company change to another company). A client never sets a key.
 * `status`, `position`, `userId` and `id` are left out on purpose, so an edit can never
 * change them.
 */
export type ApplicationChanges = Partial<
  Pick<
    Application,
    | 'company'
    | 'role'
    | 'vacancyUrl'
    | 'nextStepAt'
    | 'nextStepLabel'
    | 'notes'
    | 'logoKey'
  >
>;
