import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { stubBoardLayout } from '../../../../test/board-layout';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import {
  boardReturns,
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import { BoardPage } from './BoardPage';

// No test here drags a card. After a drag, dnd kit swallows clicks on the document for a moment, also
// once the board has unmounted, so a drag test before these ones can break them. The drag tests are
// in BoardPage.dnd.test.tsx, which has a document of its own.

const routes = [
  { path: '/', Component: BoardPage },
  { path: '/applications/:id', Component: () => <p>Application page</p> },
];

const acme = buildBoardCard({ company: 'Acme Corp' });

function sampleBoard() {
  return buildBoard({
    applied: [acme, buildBoardCard({ company: 'Lumo Health' })],
  });
}

async function renderDesktopBoard() {
  installDesktopLayout();
  stubBoardLayout();
  server.use(boardReturns(sampleBoard()));
  const rendered = renderRoutes(routes);
  // The card is on screen once the board has loaded.
  const link = await screen.findByRole('link', { name: /^Acme Corp/ });
  return { ...rendered, link };
}

describe('BoardPage cards and the keyboard', () => {
  it('opens the application with Enter', async () => {
    const { link, router } = await renderDesktopBoard();
    const user = userEvent.setup();

    act(() => link.focus());
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Application page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/applications/${acme.id}`);
  });

  it('leaves Space to the browser and describes no keyboard drag', async () => {
    const { link } = await renderDesktopBoard();

    act(() => link.focus());

    // Not prevented, so nothing picked the card up.
    expect(fireEvent.keyDown(link, { key: ' ', code: 'Space' })).toBe(true);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(link).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/press (the )?space/i)).not.toBeInTheDocument();
  });
});

describe('BoardPage drag and drop markup', () => {
  it('keeps the card a link in a plain list item', async () => {
    const { link } = await renderDesktopBoard();

    expect(link).toHaveAttribute('href', `/applications/${acme.id}`);

    // The list item carries the drag listeners only: no role and no tab stop of its own.
    const item = link.closest('li');
    expect(item).toContainElement(link);
    expect(item).not.toHaveAttribute('tabindex');
    expect(item).not.toHaveAttribute('role');
  });

  it('has no drag and drop on mobile', async () => {
    installMatchMedia();
    server.use(boardReturns(sampleBoard()));
    renderRoutes(routes);
    await screen.findByRole('link', { name: /^Acme Corp/ });

    // dnd kit always adds its live region, so without it there is no drag and drop.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
