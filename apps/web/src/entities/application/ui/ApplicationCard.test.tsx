import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { BoardCard } from '../api/board.schema';
import type { ApplicationStatus } from '../config/application-status';
import { ApplicationCard, type CardMoveState } from './ApplicationCard';

// A fixed instant. The next-step dates are built from its local calendar day
// (local noon, `days` days away), so every expectation holds in any time zone.
const NOW = new Date('2026-11-09T10:00:00Z');

function localDay(days: number): Date {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + days, 12);
}

// The label formats the card uses for a date more than six days away, or a weekday within six.
function shortDate(days: number): string {
  return localDay(days).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function weekdayDate(days: number): string {
  return localDay(days).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function buildCard(overrides: Partial<BoardCard> = {}): BoardCard {
  return {
    id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
    company: 'Lumo Health',
    role: 'Software Engineer',
    nextStepAt: localDay(1).toISOString(),
    nextStepLabel: null,
    contactCount: 3,
    logoUrl: null,
    ...overrides,
  };
}

function renderCard(card: BoardCard, status: ApplicationStatus = 'applied') {
  return render(
    <MemoryRouter>
      <ApplicationCard
        card={card}
        status={status}
        now={NOW}
        onMoveClick={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe('ApplicationCard', () => {
  it('shows the saved logo in place of the initials', () => {
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    renderCard(buildCard({ company: 'Lumo Health', logoUrl }));

    const link = screen.getByRole('link');
    expect(within(link).queryByText('LH')).not.toBeInTheDocument();
    expect(within(link).getByAltText('')).toHaveAttribute('src', logoUrl);
  });

  it('links the whole card to the application', () => {
    const card = buildCard();
    renderCard(card);

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', `/applications/${card.id}`);
    expect(within(link).getByText('Lumo Health')).toBeInTheDocument();
    expect(within(link).getByText('Software Engineer')).toBeInTheDocument();
    expect(within(link).getByText('Tomorrow')).toBeInTheDocument();
    expect(
      within(link).getByRole('img', { name: '3 contacts' }),
    ).toBeInTheDocument();
  });

  it('names the link by company, role, next step and contacts', () => {
    renderCard(buildCard());

    expect(
      screen.getByRole('link', {
        name: 'Lumo Health Software Engineer Tomorrow 3 contacts',
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ['is overdue', localDay(-2), `Overdue · ${shortDate(-2)}`, 'overdue'],
    ['is due today', localDay(0), 'Today', 'soon'],
    ['is due tomorrow', localDay(1), 'Tomorrow', 'soon'],
    ['is due within a week', localDay(4), weekdayDate(4), 'later'],
    ['is due later', localDay(10), shortDate(10), 'later'],
    ['has no next step', null, 'No next step', 'none'],
  ])(
    'shows the next step and its tone when the application %s',
    (_case, nextStepAt, expected, tone) => {
      renderCard(buildCard({ nextStepAt: nextStepAt?.toISOString() ?? null }));

      expect(screen.getByText(expected)).toHaveAttribute('data-tone', tone);
    },
  );

  it('does not show the next step label from the API', () => {
    renderCard(buildCard({ nextStepLabel: 'Recruiter call at 10:00' }));

    expect(
      screen.queryByText('Recruiter call at 10:00'),
    ).not.toBeInTheDocument();
  });

  it.each([
    [0, '0 contacts'],
    [1, '1 contact'],
    [3, '3 contacts'],
  ])('shows %i contacts as "%s"', (count, label) => {
    renderCard(buildCard({ contactCount: count }));

    expect(screen.getByRole('img', { name: label })).toHaveTextContent(
      new RegExp(`^${count}$`),
    );
  });

  it('hides the initials from assistive technology', () => {
    renderCard(buildCard());

    expect(screen.getByText('LH')).toHaveAttribute('aria-hidden', 'true');
  });

  it('names the Move button by the company and keeps it out of the link', () => {
    renderCard(buildCard());

    const button = screen.getByRole('button', {
      name: 'Move Lumo Health to another stage',
    });
    expect(
      screen.getByRole('link', { name: /^Lumo Health/ }),
    ).not.toContainElement(button);
  });

  it('reports the card id when Move is pressed, without opening the card', async () => {
    const user = userEvent.setup();
    const onMoveClick = vi.fn();
    const card = buildCard();
    render(
      <MemoryRouter>
        <ApplicationCard
          card={card}
          status="applied"
          now={NOW}
          onMoveClick={onMoveClick}
        />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole('button', { name: 'Move Lumo Health to another stage' }),
    );

    expect(onMoveClick).toHaveBeenCalledExactlyOnceWith(card.id);
  });
});

describe('ApplicationCard after a move', () => {
  function renderMoved(moveState?: CardMoveState) {
    render(
      <MemoryRouter>
        <ApplicationCard
          card={buildCard()}
          status="applied"
          now={NOW}
          moveState={moveState}
          onMoveClick={vi.fn()}
        />
      </MemoryRouter>,
    );
    // The attribute is the only trace of the opacity and the border: the tests load no CSS.
    return screen.getByText('Lumo Health').closest('[data-move-state]');
  }

  it.each(['saving', 'rolled-back'] as const)(
    'marks a card that is %s',
    (moveState) => {
      expect(renderMoved(moveState)).toHaveAttribute(
        'data-move-state',
        moveState,
      );
    },
  );

  it('does not mark a card that was not moved', () => {
    expect(renderMoved()).toBeNull();
  });
});

describe('ApplicationCard on a rejected application', () => {
  it.each([
    ['in the past', localDay(-2), shortDate(-2)],
    ['in the future', localDay(4), shortDate(4)],
  ])(
    'shows a next step %s as a neutral plain date',
    (_case, nextStepAt, expected) => {
      renderCard(
        buildCard({ nextStepAt: nextStepAt.toISOString() }),
        'rejected',
      );

      expect(screen.getByText(expected)).toHaveAttribute('data-tone', 'later');
      expect(screen.queryByText(/Overdue/)).not.toBeInTheDocument();
    },
  );

  it('shows no next step when the rejected application has no date', () => {
    renderCard(buildCard({ nextStepAt: null }), 'rejected');

    expect(screen.getByText('No next step')).toHaveAttribute(
      'data-tone',
      'none',
    );
  });

  it('keeps the overdue tone on an offer', () => {
    renderCard(buildCard({ nextStepAt: localDay(-2).toISOString() }), 'offer');

    expect(screen.getByText(`Overdue · ${shortDate(-2)}`)).toHaveAttribute(
      'data-tone',
      'overdue',
    );
  });
});
