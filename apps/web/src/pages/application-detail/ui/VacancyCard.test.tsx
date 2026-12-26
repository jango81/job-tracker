import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VacancyCard, type VacancyCardProps } from './VacancyCard';

const LINK = 'https://careers.lumohealth.example/jobs/software-engineer-1042';
const LINK_TEXT = 'careers.lumohealth.example/jobs/software-engineer-1042';
// 09:00 UTC on the 19th of October: the same day in every zone from UTC-9 to UTC+14.
const CREATED_AT = '2026-10-19T09:00:00.000Z';

function renderCard(props: Partial<VacancyCardProps> = {}) {
  return render(
    <VacancyCard vacancyUrl={LINK} createdAt={CREATED_AT} {...props} />,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('VacancyCard', () => {
  it('shows the link as an external link without the scheme', () => {
    renderCard();

    const link = screen.getByRole('link', {
      name: `${LINK_TEXT} (opens in a new tab)`,
    });
    expect(link).toHaveAttribute('href', LINK);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('title', LINK);
    expect(link).toHaveTextContent(LINK_TEXT);
    expect(link).not.toHaveTextContent('https://');
  });

  it('names the card by its Vacancy heading', () => {
    renderCard();

    expect(screen.getByRole('region', { name: 'Vacancy' })).toBeInTheDocument();
  });

  it('shows the saved date in the local calendar day', () => {
    renderCard();

    expect(screen.getByText('Saved Oct 19')).toBeInTheDocument();
  });

  it.each([
    {
      zone: 'Asia/Kolkata',
      createdAt: '2026-10-19T20:30:00.000Z',
      label: 'Saved Oct 20',
    },
    {
      zone: 'America/New_York',
      createdAt: '2026-10-19T20:30:00.000Z',
      label: 'Saved Oct 19',
    },
  ])('uses the local date in $zone', ({ zone, createdAt, label }) => {
    vi.stubEnv('TZ', zone);
    renderCard({ createdAt });

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('shows a saved value that is not a web link as plain text, not as a link', () => {
    renderCard({ vacancyUrl: 'javascript:alert(1)' });

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
  });

  it('says that no link is saved when there is none', () => {
    renderCard({ vacancyUrl: null });

    expect(screen.getByText('No vacancy link saved.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Saved Oct 19')).toBeInTheDocument();
  });
});
