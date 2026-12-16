import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { buildBoardCard } from '../../../../test/msw/handlers/board';
import { StageCards } from './StageCards';

describe('StageCards', () => {
  it('marks the card that is being saved in a plain list item', () => {
    const acme = buildBoardCard({ company: 'Acme Corp' });
    const lumo = buildBoardCard({ company: 'Lumo Health' });

    render(
      <MemoryRouter>
        <StageCards
          status="applied"
          count={2}
          cards={[acme, lumo]}
          now={new Date('2026-11-09T10:00:00Z')}
          moveStates={new Map([[acme.id, 'saving']])}
          onMoveClick={() => {}}
          emptyHint="Use New to add one."
        />
      </MemoryRouter>,
    );

    // The attribute is the only trace of the opacity: the tests load no CSS.
    const marked = Array.from(
      screen.getByRole('list').querySelectorAll('[data-move-state="saving"]'),
    );
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent('Acme Corp');
  });
});
