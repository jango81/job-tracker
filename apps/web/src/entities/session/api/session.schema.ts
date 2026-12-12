import { z } from 'zod';

/** Mirrors `apps/api/src/users/dto/user-response.dto.ts`. Unknown keys are stripped. */
export const userSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});

export type User = z.infer<typeof userSchema>;
