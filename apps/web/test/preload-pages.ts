/**
 * Loads every lazy page module that `app/router/routes.tsx` imports, so the first test that needs
 * one does not pay the cold Vite transform inside its own `findBy*` timeout. Call it from `beforeAll`.
 */
export async function preloadPages(): Promise<void> {
  await Promise.all([
    import('@/pages/login'),
    import('@/pages/board'),
    import('@/pages/application-form'),
    import('@/pages/application-detail'),
    import('@/pages/contacts'),
    import('@/pages/not-found'),
  ]);
}
