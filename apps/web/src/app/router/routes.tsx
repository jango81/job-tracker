import type { RouteObject } from 'react-router';
import { AppShell } from '@/widgets/app-shell';
import { RedirectIfSignedIn } from './components/RedirectIfSignedIn';
import { RequireSession } from './components/RequireSession';
import { RootLayout } from './components/RootLayout';
import { RouteErrorPage } from './components/RouteErrorPage';

/** Route objects of the app; every page is lazy-loaded. */
export const routes: RouteObject[] = [
  {
    // Waits for the session first (one full-page loader), then renders the page.
    Component: RootLayout,
    // Catches a failed page render and a failed page chunk for every route below.
    ErrorBoundary: RouteErrorPage,
    // Rendered while the first lazy page loads; the session loader lives in RootLayout.
    HydrateFallback: () => null,
    children: [
      {
        // Only `/login` is open to anonymous users; a signed-in user is sent on from it.
        Component: RedirectIfSignedIn,
        children: [
          {
            path: '/login',
            lazy: async () => {
              const { LoginPage } = await import('@/pages/login');
              return { Component: LoginPage };
            },
          },
        ],
      },
      {
        // Every other route needs a session; anonymous users go to `/login` first.
        Component: RequireSession,
        children: [
          {
            // The app shell frames the signed-in pages: the sidebar or the mobile menu, and `main`.
            Component: AppShell,
            children: [
              {
                path: '/',
                lazy: async () => {
                  const { BoardPage } = await import('@/pages/board');
                  return { Component: BoardPage };
                },
              },
              {
                path: '/applications/new',
                lazy: async () => {
                  const { ApplicationFormPage } =
                    await import('@/pages/application-form');
                  return {
                    Component: () => <ApplicationFormPage mode="create" />,
                  };
                },
              },
              {
                path: '/applications/:id',
                lazy: async () => {
                  const { ApplicationDetailPage } =
                    await import('@/pages/application-detail');
                  return { Component: ApplicationDetailPage };
                },
              },
              {
                path: '/applications/:id/edit',
                lazy: async () => {
                  const { ApplicationFormPage } =
                    await import('@/pages/application-form');
                  return {
                    Component: () => <ApplicationFormPage mode="edit" />,
                  };
                },
              },
              {
                path: '/contacts',
                lazy: async () => {
                  const { ContactsPage } = await import('@/pages/contacts');
                  return { Component: ContactsPage };
                },
              },
            ],
          },
          {
            // Outside the shell: the not-found page renders its own `main` and has no navigation.
            path: '*',
            lazy: async () => {
              const { NotFoundPage } = await import('@/pages/not-found');
              return { Component: NotFoundPage };
            },
          },
        ],
      },
    ],
  },
];
