/** Query keys of the application entity. The key list is in `apps/web/docs/mvp-plan.md`. */
export const applicationKeys = {
  board: () => ['board'] as const,
  contacts: () => ['contacts'] as const,
  detail: (id: string) => ['application', id] as const,
  history: (id: string) => ['application', id, 'history'] as const,
  extractionAvailability: () => ['extraction-availability'] as const,
};
