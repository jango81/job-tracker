import type { RouteObject } from 'react-router';
import { RootLayout } from './RootLayout';
import { RouteErrorPage } from './RouteErrorPage';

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
        path: '/login',
        lazy: async () => {
          const { LoginPage } = await import('@/pages/login');
          return { Component: LoginPage };
        },
      },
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
          return { Component: () => <ApplicationFormPage mode="create" /> };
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
          return { Component: () => <ApplicationFormPage mode="edit" /> };
        },
      },
      {
        path: '/contacts',
        lazy: async () => {
          const { ContactsPage } = await import('@/pages/contacts');
          return { Component: ContactsPage };
        },
      },
      {
        path: '*',
        lazy: async () => {
          const { NotFoundPage } = await import('@/pages/not-found');
          return { Component: NotFoundPage };
        },
      },
    ],
  },
];
