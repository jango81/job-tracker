import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VacancyMatchCard } from './VacancyMatchCard';

describe('VacancyMatchCard', () => {
  it('shows the Coming later placeholder with its explanation', () => {
    render(<VacancyMatchCard />);

    const region = screen.getByRole('region', { name: 'Vacancy match' });
    expect(within(region).getByText('Coming later')).toBeInTheDocument();
    expect(
      within(region).getByText(
        'This slot will compare the vacancy with your profile and suggest what to prepare for the interview.',
      ),
    ).toBeInTheDocument();
  });

  it('has no button or link, because the feature is not built yet', () => {
    render(<VacancyMatchCard />);

    const region = screen.getByRole('region', { name: 'Vacancy match' });
    expect(within(region).queryByRole('button')).not.toBeInTheDocument();
    expect(within(region).queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps the Coming later pill outside the heading', () => {
    render(<VacancyMatchCard />);

    const heading = screen.getByRole('heading', { name: 'Vacancy match' });
    expect(heading).not.toHaveTextContent('Coming later');
  });
});
