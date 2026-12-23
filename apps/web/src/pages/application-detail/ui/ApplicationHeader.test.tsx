import { createRef } from 'react';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ApplicationStatus } from '@/entities/application';
import { buildApplication } from '../../../../test/msw/handlers/application';
import { renderRoutes } from '../../../../test/render';
import { ApplicationHeader } from './ApplicationHeader';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';

function renderHeader({
  status = 'interview',
  applied = { kind: 'date', label: 'Nov 7' },
}: {
  status?: ApplicationStatus;
  applied?: Parameters<typeof ApplicationHeader>[0]['applied'];
} = {}) {
  const application = buildApplication({
    id: APPLICATION_ID,
    company: 'Lumo Health',
    role: 'Software Engineer',
    status,
  });
  const headingRef = createRef<HTMLHeadingElement>();
  renderRoutes([
    {
      path: '*',
      element: (
        <ApplicationHeader
          application={application}
          applied={applied}
          headingRef={headingRef}
        />
      ),
    },
  ]);
  return { headingRef };
}

describe('ApplicationHeader', () => {
  it.each([
    { status: 'applied' as const, href: '/' },
    { status: 'interview' as const, href: '/?stage=interview' },
  ])(
    'links back to the board stage of a $status application',
    ({ status, href }) => {
      renderHeader({ status });

      const back = screen.getByRole('link', { name: 'Back to board' });
      expect(back).toHaveAttribute('href', href);
      expect(back).toHaveTextContent('Board');
    },
  );

  it('shows the stage as a badge next to the role, outside the heading', () => {
    renderHeader({ status: 'interview' });

    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Software Engineer',
    });
    // The title row holds the badge; the select also shows the stage, so only the row is searched.
    const badge = within(heading.parentElement ?? heading).getByText(
      'Interview',
    );
    expect(heading).not.toContainElement(badge);
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Interview',
    );
  });

  it('shows the initials of the company in the avatar', () => {
    renderHeader();

    expect(screen.getByText('LH')).toBeInTheDocument();
  });

  it('links Edit to the edit page of the application', () => {
    renderHeader();

    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/applications/${APPLICATION_ID}/edit`,
    );
  });

  it('shows the company and the Applied date in the subtitle', () => {
    renderHeader({ applied: { kind: 'date', label: 'Nov 7' } });

    expect(screen.getByText('Lumo Health · Applied Nov 7')).toBeInTheDocument();
  });

  it('shows the company alone while the Applied date is not known', () => {
    renderHeader({ applied: { kind: 'unavailable' } });

    expect(screen.getByText('Lumo Health')).toBeInTheDocument();
  });
});
