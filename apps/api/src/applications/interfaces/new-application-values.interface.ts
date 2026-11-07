import type { Application } from '../entities/application.entity.js';

/**
 * Column values of a new application that come from the request body, with every unset
 * field already `null`. `id`, `userId`, `status` and `boardOrder` are left out on
 * purpose: the service sets them.
 */
export type NewApplicationValues = Pick<
  Application,
  'company' | 'role' | 'vacancyUrl' | 'nextStepAt' | 'nextStepLabel' | 'notes'
>;
