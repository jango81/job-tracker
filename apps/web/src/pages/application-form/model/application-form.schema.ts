import { z } from 'zod';
import { APPLICATION_STATUSES } from '@/entities/application';

/**
 * The shape of the application form values. Rules (required, limits, link format) come with the
 * validation step; until then every field is a string and the stage is one of the six stages.
 */
export const applicationFormSchema = z.object({
  company: z.string(),
  role: z.string(),
  vacancyUrl: z.string(),
  stage: z.enum(APPLICATION_STATUSES),
  nextStepLabel: z.string(),
  nextStepDate: z.string(),
  nextStepTime: z.string(),
  notes: z.string(),
});

export type ApplicationFormValues = z.infer<typeof applicationFormSchema>;
