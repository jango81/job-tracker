import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { BoardCard } from '@/entities/application';
import { ApplicationMatch } from './ApplicationMatch';

const NOW = new Date('2026-11-09T10:00:00Z');

function buildCard(overrides: Partial<BoardCard> = {}): BoardCard {
  return {
    id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
    company: 'Lumo Health',
    role: 'Software Engineer',
    nextStepAt: null,
    nextStepLabel: null,
    contactCount: 0,
    logoUrl: null,
    ...overrides,
  };
}

function renderMatch(card: BoardCard) {
  return render(
    <MemoryRouter>
      <ApplicationMatch status="applied" card={card} now={NOW} query="" />
    </MemoryRouter>,
  );
}

describe('ApplicationMatch', () => {
  it('shows the saved logo in the avatar instead of the initials', () => {
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    renderMatch(buildCard({ logoUrl }));

    const link = screen.getByRole('link');
    expect(within(link).getByAltText('')).toHaveAttribute('src', logoUrl);
    expect(within(link).queryByText('LH')).not.toBeInTheDocument();
  });

  it('shows the initials when the application has no logo', () => {
    renderMatch(buildCard());

    expect(screen.getByRole('link')).toHaveTextContent('LH');
  });
});
