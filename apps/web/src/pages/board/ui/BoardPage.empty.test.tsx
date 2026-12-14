import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import { installDesktopLayout } from '../../../../test/match-media';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { BoardPage } from './BoardPage';

const routes = [{ path: '/', Component: BoardPage }];

describe('BoardPage empty board', () => {
  beforeEach(() => {
    installDesktopLayout();
  });

  it('shows the start panel with a link to the form, and keeps the six stage columns', async () => {
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes);

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Start your search',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Add the first application you sent. It lands in Applied and moves through the stages from there.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Add application' }),
    ).toHaveAttribute('href', '/applications/new');
    expect(screen.getByRole('region', { name: 'Applied' })).toHaveTextContent(
      'No applications in Applied',
    );
    for (const stage of [
      'Wishlist',
      'Applied',
      'Screening',
      'Interview',
      'Offer',
      'Rejected',
    ]) {
      expect(screen.getByRole('region', { name: stage })).toBeInTheDocument();
    }
  });

  it('hides the search field and the filter chips', async () => {
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes);

    await screen.findByRole('heading', { name: 'Start your search' });
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'Filter by next step' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the heading and the New application link, and reads "No applications yet"', async () => {
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes);

    expect(await screen.findByText('No applications yet')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'New application' }),
    ).toHaveAttribute('href', '/applications/new');
  });

  it('is not empty when the only application is rejected: it reads "0 active applications" with the search and chips', async () => {
    server.use(
      boardReturns(
        buildBoard({
          rejected: [buildBoardCard({ company: 'Halo Logistics' })],
        }),
      ),
    );

    renderRoutes(routes);

    expect(
      await screen.findByText('0 active applications'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Start your search' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(
      within(
        screen.getByRole('group', { name: 'Filter by next step' }),
      ).getAllByRole('button'),
    ).toHaveLength(3);
    expect(
      within(screen.getByRole('region', { name: 'Rejected' })).getByRole(
        'listitem',
      ),
    ).toHaveTextContent('Halo Logistics');
  });

  it('shows the empty state, not "No applications match", when the URL has a search', async () => {
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes, { initialEntries: ['/?q=x'] });

    expect(
      await screen.findByRole('heading', { name: 'Start your search' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No applications match/)).not.toBeInTheDocument();
    expect(screen.queryByText('Clear filters')).not.toBeInTheDocument();
  });

  it('shows the empty state, not "No applications match this filter", when the URL has a chip', async () => {
    server.use(boardReturns(buildBoard()));

    renderRoutes(routes, { initialEntries: ['/?filter=overdue'] });

    expect(
      await screen.findByRole('heading', { name: 'Start your search' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No applications match/)).not.toBeInTheDocument();
  });
});
