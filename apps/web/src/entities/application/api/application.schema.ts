import { z } from 'zod';
import { APPLICATION_STATUSES } from '../config/application-status';
import { logoUrlSchema } from './logo-url.schema';
import { recruiterContactSchema } from './recruiter-contact.schema';

/**
 * Mirrors `apps/api/src/applications/dto/application-response.dto.ts`. Unknown keys are stripped.
 * Dates stay strings, as the API sends them; the form converts them where it needs local values.
 */
export const applicationSchema = z.object({
  id: z.uuid(),
  company: z.string(),
  role: z.string(),
  vacancyUrl: z.string().nullable(),
  status: z.enum(APPLICATION_STATUSES),
  position: z.number().int().nonnegative(),
  nextStepAt: z.iso.datetime({ offset: true }).nullable(),
  nextStepLabel: z.string().nullable(),
  notes: z.string().nullable(),
  logoUrl: logoUrlSchema,
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type Application = z.infer<typeof applicationSchema>;

/**
 * The answer of `GET /applications/:id`: the application with its recruiter contacts, in the API's
 * order. Only this read carries the contacts; the other answers are plain `Application`s.
 */
export const applicationDetailSchema = applicationSchema.extend({
  contacts: z.array(recruiterContactSchema),
});

export type ApplicationDetail = z.infer<typeof applicationDetailSchema>;
