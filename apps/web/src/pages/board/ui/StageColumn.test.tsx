import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { buildBoardCard } from '../../../../test/msw/handlers/board';
import { StageColumn } from './StageColumn';

function renderColumn(props: Parameters<typeof StageColumn>[0]) {
  return render(
    <MemoryRouter>
      <StageColumn {...props} />
    </MemoryRouter>,
  );
}

describe('StageColumn', () => {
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
  });

  it('shows no empty text when the stage has cards', () => {
    renderColumn({
      status: 'offer',
      count: 1,
      cards: [buildBoardCard()],
    });

    expect(screen.queryByText(/No applications in/)).not.toBeInTheDocument();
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
});
