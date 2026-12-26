import { z } from 'zod';

/**
 * Mirrors `apps/api/src/applications/dto/recruiter-contact-response.dto.ts`. Unknown keys are
 * stripped. The optional fields are `null` when not set.
 */
export const recruiterContactSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  profileUrl: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type RecruiterContact = z.infer<typeof recruiterContactSchema>;
