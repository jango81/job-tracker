import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { RedirectIfSignedIn } from '@/app/router/components/RedirectIfSignedIn';
import { RequireSession } from '@/app/router/components/RequireSession';
import { RootLayout } from '@/app/router/components/RootLayout';
import { AppShell } from '@/widgets/app-shell';
import { LoginPage } from '@/pages/login';
import { BoardStub } from './board-stub';

/**
 * The real root layout, both route guards and the app shell, with the real sign-in page and the
 * given component as the board route (`/`). The other protected pages are small stubs. Use it for
 * guard tests; the lazy pages of the app are not needed.
 */
export function guardedRoutesWith(Board: ComponentType): RouteObject[] {
  return [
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
                { path: '/', Component: Board },
                { path: '/applications/:id', Component: BoardStub },
                { path: '/contacts', Component: BoardStub },
              ],
            },
          ],
        },
      ],
    },
  ];
}

export const guardedRoutes: RouteObject[] = guardedRoutesWith(BoardStub);
