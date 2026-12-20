import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { buildBoardCard } from '../../../../test/msw/handlers/board';
import { StageColumn, type StageColumnProps } from './StageColumn';

// A fixed time for the next-step labels; the labels themselves are tested in the card.
const NOW = new Date('2026-11-09T10:00:00Z');

function renderColumn(
  props: Omit<StageColumnProps, 'now' | 'moveStates' | 'onMoveClick'> & {
    now?: Date;
  },
) {
  return render(
    <MemoryRouter>
      <StageColumn
        now={NOW}
        moveStates={new Map()}
        onMoveClick={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe('StageColumn', () => {
  it('links each card to its application', () => {
    const acme = buildBoardCard({ company: 'Acme Corp' });
    const lumo = buildBoardCard({ company: 'Lumo Health' });
    renderColumn({ status: 'applied', count: 2, cards: [acme, lumo] });

    expect(screen.getByRole('link', { name: /^Acme Corp/ })).toHaveAttribute(
      'href',
      `/applications/${acme.id}`,
    );
    expect(screen.getByRole('link', { name: /^Lumo Health/ })).toHaveAttribute(
      'href',
      `/applications/${lumo.id}`,
    );
  });

  it('shows the full count even when fewer cards are passed', () => {
    renderColumn({
      status: 'applied',
      count: 5,
      cards: [buildBoardCard({ company: 'Acme Corp' })],
    });

    expect(screen.getByText('5')).toHaveTextContent('5 applications');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the empty text when the stage has no applications', () => {
    renderColumn({ status: 'offer', count: 0, cards: [] });

    expect(screen.getByText('No applications in Offer')).toBeInTheDocument();
    expect(
      screen.getByText('Drag a card here, or add one.'),
    ).toBeInTheDocument();
  });

  it('shows no empty text when the stage has cards', () => {
    renderColumn({
      status: 'offer',
      count: 1,
      cards: [buildBoardCard()],
    });

    expect(screen.queryByText(/No applications in/)).not.toBeInTheDocument();
    expect(
      screen.queryByText('Drag a card here, or add one.'),
    ).not.toBeInTheDocument();
  });

  it('names the stage by its heading only, and links to the form with the stage', () => {
    renderColumn({ status: 'interview', count: 0, cards: [] });

    expect(
      screen.getByRole('region', { name: 'Interview' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Add application to Interview' }),
    ).toHaveAttribute('href', '/applications/new?stage=interview');
  });

  it('says "No matches" when the stage has applications but the filter shows none', () => {
    renderColumn({ status: 'applied', count: 2, cards: [] });

    expect(screen.getByText('No matches')).toBeInTheDocument();
    expect(screen.queryByText(/No applications in/)).not.toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('shows no "No matches" text for an empty stage', () => {
    renderColumn({ status: 'applied', count: 0, cards: [] });

    expect(screen.queryByText('No matches')).not.toBeInTheDocument();
  });
});
