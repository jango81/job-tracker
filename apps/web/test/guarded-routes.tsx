import type { RouteObject } from 'react-router';
import { RedirectIfSignedIn } from '@/app/router/components/RedirectIfSignedIn';
import { RequireSession } from '@/app/router/components/RequireSession';
import { RootLayout } from '@/app/router/components/RootLayout';
import { AppShell } from '@/widgets/app-shell';
import { LoginPage } from '@/pages/login';
import { BoardStub } from './board-stub';

/**
 * The real root layout, both route guards and the app shell, with the real sign-in page and small
 * protected pages. Use it for guard tests; the lazy pages of the app are not needed.
 */
export const guardedRoutes: RouteObject[] = [
  {
    Component: RootLayout,
    children: [
      {
        Component: RedirectIfSignedIn,
        children: [{ path: '/login', Component: LoginPage }],
      },
      {
        Component: RequireSession,
        children: [
          {
            Component: AppShell,
            children: [
              { path: '/', Component: BoardStub },
              { path: '/applications/:id', Component: BoardStub },
              { path: '/contacts', Component: BoardStub },
            ],
          },
        ],
      },
    ],
  },
];
