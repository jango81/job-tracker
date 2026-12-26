import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RecruiterContact } from '@/entities/application';
import { ToastProvider } from '@/shared/ui';
import { buildContact } from '../../../../test/msw/handlers/application';
import { RecruiterContactsCard } from './RecruiterContactsCard';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';

function renderCard(contacts: RecruiterContact[]) {
  // The card reads the query cache and shows toasts, so it renders with the same providers as the app.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RecruiterContactsCard
          applicationId={APPLICATION_ID}
          contacts={contacts}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** The row at `index`; the test fails when the card has no row there. */
function rowAt(index: number): HTMLElement {
  const row = screen.getAllByRole('listitem').at(index);
  if (row === undefined) throw new Error(`No contact row at ${index}`);
  return row;
}

describe('RecruiterContactsCard', () => {
  it('shows the count in the heading and one row per contact, in the order the API gives', () => {
    renderCard([
      buildContact({ name: 'Ada Lovelace' }),
      buildContact({ name: 'Grace Hopper' }),
      buildContact({ name: 'Linus Torvalds' }),
    ]);

    expect(
      screen.getByRole('heading', { name: 'Recruiter contacts · 3' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(within(rowAt(0)).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(rowAt(1)).getByText('Grace Hopper')).toBeInTheDocument();
    expect(within(rowAt(2)).getByText('Linus Torvalds')).toBeInTheDocument();
  });

  it('shows the empty state when the application has no contacts', () => {
    renderCard([]);

    expect(
      screen.getByRole('heading', { name: 'Recruiter contacts · 0' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No contacts yet.')).toBeInTheDocument();
    expect(
      within(
        screen.getByRole('region', { name: /Recruiter contacts/ }),
      ).queryByRole('list'),
    ).not.toBeInTheDocument();
  });

  it('shows only the name, the initials are hidden from assistive technology, and no link', () => {
    renderCard([
      buildContact({
        name: 'jane roe',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      }),
    ]);

    const row = rowAt(0);
    expect(within(row).getByText('jane roe')).toBeInTheDocument();
    expect(within(row).queryByRole('link')).not.toBeInTheDocument();
    const initials = screen.getByText('JR');
    expect(initials).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the initials of a single word and of a name with a character outside the BMP', () => {
    renderCard([
      buildContact({ id: '30000000-0000-4000-8000-000000000201', name: 'Mia' }),
      buildContact({
        id: '30000000-0000-4000-8000-000000000202',
        name: '𝒜da Lovelace',
      }),
    ]);

    expect(screen.getByText('M')).toBeInTheDocument();
    expect(screen.getByText('𝒜L')).toBeInTheDocument();
  });

  it('links the email with a mailto address and the phone with a tel number', () => {
    renderCard([
      buildContact({
        name: 'Jane Recruiter',
        email: 'jane.recruiter@example.com',
        phone: '+358 40 123-45 67',
      }),
    ]);

    expect(
      screen.getByRole('link', { name: 'jane.recruiter@example.com' }),
    ).toHaveAttribute('href', 'mailto:jane.recruiter@example.com');
    expect(
      screen.getByRole('link', { name: '+358 40 123-45 67' }),
    ).toHaveAttribute('href', 'tel:+358401234567');
  });

  it('shows a phone without digits as text, with no tel link', () => {
    renderCard([buildContact({ name: 'Jane', email: null, phone: '+ - ()' })]);

    expect(screen.getByText('+ - ()')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens an http or https profile link in a new tab, with its own name', () => {
    renderCard([
      buildContact({
        name: 'Jane',
        profileUrl: 'https://www.linkedin.com/in/jane-recruiter',
      }),
    ]);

    const link = screen.getByRole('link', {
      name: 'www.linkedin.com/in/jane-recruiter (opens in a new tab)',
    });
    expect(link).toHaveAttribute(
      'href',
      'https://www.linkedin.com/in/jane-recruiter',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows a profile value that is not an http or https link as text, never as a link', () => {
    renderCard([
      buildContact({
        name: 'Jane',
        email: null,
        profileUrl: 'javascript:alert(1)',
      }),
    ]);

    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the note as plain text, with markup kept literal', () => {
    const note = '<img src=x onerror=alert(1)> *bold* line two';
    renderCard([buildContact({ name: 'Jane', note })]);

    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByText(note).tagName).toBe('P');
  });
});
