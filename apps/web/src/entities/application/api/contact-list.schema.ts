import { z } from 'zod';
import { APPLICATION_STATUSES } from '../config/application-status';
import { recruiterContactSchema } from './recruiter-contact.schema';

/**
 * Mirrors `apps/api/src/applications/dto/contact-list-item.dto.ts`: a recruiter contact with the
 * application it belongs to. Unknown keys are stripped. The application summary carries no notes,
 * vacancy link or owner.
 */
export const contactListItemSchema = recruiterContactSchema.extend({
  application: z.object({
    id: z.uuid(),
    company: z.string(),
    role: z.string(),
    status: z.enum(APPLICATION_STATUSES),
  }),
});

/**
 * Mirrors `apps/api/src/applications/dto/contact-list-response.dto.ts`: every contact of the user,
 * oldest first, in one list. A person linked to two applications appears twice.
 */
export const contactListSchema = z.object({
  items: z.array(contactListItemSchema),
});

export type ContactListItem = z.infer<typeof contactListItemSchema>;
export type ContactList = z.infer<typeof contactListSchema>;
