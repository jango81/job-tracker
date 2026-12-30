import type { Application } from '../entities/application.entity.js';

/**
 * Column values of a partial application update: only the fields a client may edit
 * directly. `status`, `position`, `userId` and `id` are left out on purpose, so an
 * edit can never change them. A logo can only be removed, so `logoKey` is only `null`.
 */
export type ApplicationChanges = Partial<
  Pick<
    Application,
    'company' | 'role' | 'vacancyUrl' | 'nextStepAt' | 'nextStepLabel' | 'notes'
  >
> & { logoKey?: null };
