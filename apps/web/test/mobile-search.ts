import type { QueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { createElement, type ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { TEST_USER_ID } from './access-token';
import { buildBoard, buildBoardCard } from './msw/handlers/board';
import { renderRoutes, type RenderedRoutes } from './render';
import {
  MobileSearchPage,
  type SearchComponentProps,
} from './mobile-search-page';

/** A fixed instant for the next-step tones. The tests fake only `Date`, so timers stay real. */
export const SEARCH_NOW = new Date('2026-11-09T10:00:00Z');

/** The user of the search. Recent searches are kept under this id. */
export const SEARCH_USER_ID = TEST_USER_ID;

/** Local noon `days` calendar days from `SEARCH_NOW`, as the API sends it. Holds in every time zone. */
export function localDay(days: number): string {
  return new Date(
    SEARCH_NOW.getFullYear(),
    SEARCH_NOW.getMonth(),
    SEARCH_NOW.getDate() + days,
    12,
  ).toISOString();
}

/**
 * A board with a fixed set of applications, and the cards by name so a test can use their ids.
 * Overdue: Acme only (Birchway is rejected). Due soon: Lumo (+2 days) and Polar (today); Halo is
 * rejected. Interview: Nimbus.
 */
export function buildSearchBoard() {
  const cards = {
    acme: buildBoardCard({
      company: 'Acme Corp',
      role: 'Backend Developer',
      nextStepAt: localDay(-1),
    }),
    lumo: buildBoardCard({
      company: 'Lumo Health',
      role: 'Software Engineer',
      nextStepAt: localDay(2),
    }),
    polar: buildBoardCard({
      company: 'Polar Payments',
      role: 'Security Analyst',
      nextStepAt: localDay(0),
    }),
    nimbus: buildBoardCard({
      company: 'Nimbus Labs',
      role: 'Data Analyst',
      nextStepAt: localDay(10),
    }),
    istanbul: buildBoardCard({
      company: 'İstanbul Labs',
      role: 'Data Engineer',
      nextStepAt: null,
    }),
    birchway: buildBoardCard({
      company: 'Birchway Retail',
      role: 'Web Developer',
      nextStepAt: localDay(-3),
    }),
    halo: buildBoardCard({
      company: 'Halo Logistics',
      role: 'Backend Developer',
      nextStepAt: localDay(1),
    }),
  };
  const board = buildBoard({
    applied: [cards.acme],
    screening: [cards.lumo, cards.polar],
    interview: [cards.nimbus],
    offer: [cards.istanbul],
    rejected: [cards.birchway, cards.halo],
  });
  return { board, cards };
}

/**
 * Renders the search in a top bar over a page, with two routes to navigate between: the board and
 * an application page. `seed` runs before anything mounts, so a test can cache the board.
 */
export function renderMobileSearch({
  Search,
  userId = SEARCH_USER_ID,
  path = '/',
  seed,
}: {
  /** The search component under test, passed in by the widget's own tests. */
  Search: ComponentType<SearchComponentProps>;
  userId?: string;
  path?: string;
  seed?: (queryClient: QueryClient) => void;
}): RenderedRoutes {
  const routes: RouteObject[] = [
    {
      element: createElement(MobileSearchPage, { userId, Search }),
      children: [
        { path: '/', element: createElement('p', null, 'Board page') },
        {
          path: '/applications/:id',
          element: createElement('p', null, 'Application page'),
        },
      ],
    },
  ];
  return renderRoutes(routes, { initialEntries: [path], seed });
}

/** Presses the Search button and returns the search layer once it is open. */
export async function openSearch(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Search' }));
  return screen.findByRole('dialog', { name: 'Search' });
}
