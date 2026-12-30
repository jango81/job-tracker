import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildBoardCard } from '../../../../../test/msw/handlers/board';
import { renderRoutes } from '../../../../../test/render';
import { ApplicationMatch } from './ApplicationMatch';

describe('ApplicationMatch', () => {
  it('shows the logo of the card', () => {
    const logoKey = '0123456789abcdef'.repeat(4);
    renderRoutes([
      {
        path: '*',
        element: (
          <ApplicationMatch
            status="applied"
            card={buildBoardCard({ logoKey })}
            now={new Date('2026-11-09T10:00:00Z')}
            query="acme"
          />
        ),
      },
    ]);

    expect(screen.getByRole('presentation', { hidden: true })).toHaveAttribute(
      'src',
      `/logos/${logoKey}`,
    );
  });
});
