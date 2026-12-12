/** Query keys of the session entity. The key list is in `apps/web/docs/mvp-plan.md`. */
export const sessionKeys = {
  me: () => ['me'] as const,
  /** Set when the session ended by a sign-out. Read only through `useMe`; cleared by sign-in. */
  signedOut: () => ['session', 'signed-out'] as const,
};

/**
 * Mutation key of sign-in and sign-up. The page reads it to lock the tabs while a request is
 * pending, and the session start keeps the running mutation under it.
 */
export const authenticateMutationKey = ['session', 'authenticate'] as const;
