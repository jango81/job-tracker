import { z } from 'zod';

export const HIDDEN_CHARACTERS_MESSAGE =
  'This text has hidden characters that cannot be saved. Remove them or type it again.';

/** Adds the hidden-character issue when the value does not match the text pattern. */
export function rejectHiddenCharacters(pattern: RegExp) {
  return (value: string, ctx: z.RefinementCtx) => {
    if (!pattern.test(value)) {
      ctx.addIssue({ code: 'custom', message: HIDDEN_CHARACTERS_MESSAGE });
    }
  };
}
