import { createRef } from 'react';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ApplicationStatus } from '@/entities/application';
import {
  installDesktopLayout,
  installMatchMedia,
} from '../../../../test/match-media';
import { DESKTOP_QUERY } from '@/shared/lib';
import { buildApplication } from '../../../../test/msw/handlers/application';
import { renderRoutes } from '../../../../test/render';
import { ApplicationHeader } from './ApplicationHeader';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';

function renderHeader({
  status = 'interview',
  applied = { kind: 'date', label: 'Nov 7' },
  logoUrl = null,
}: {
  status?: ApplicationStatus;
  applied?: Parameters<typeof ApplicationHeader>[0]['applied'];
  logoUrl?: string | null;
} = {}) {
  const application = buildApplication({
    id: APPLICATION_ID,
    company: 'Lumo Health',
    role: 'Software Engineer',
    status,
    logoUrl,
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

  it('shows the saved logo in the avatar instead of the initials', () => {
    const logoUrl = 'https://storage.example.com/company-logos/5f0c.webp';
    renderHeader({ logoUrl });

    expect(screen.getByAltText('')).toHaveAttribute('src', logoUrl);
    expect(screen.queryByText('LH')).not.toBeInTheDocument();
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

describe('ApplicationHeader layouts', () => {
  it('shows one Edit link on mobile', () => {
    installMatchMedia();
    renderHeader();

    const edit = screen.getAllByRole('link', { name: 'Edit' });
    expect(edit).toHaveLength(1);
    expect(edit[0]).toHaveAttribute(
      'href',
      `/applications/${APPLICATION_ID}/edit`,
    );
  });

  it('shows one Edit link on desktop', () => {
    installDesktopLayout();
    renderHeader();

    expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(1);
  });

  it('tabs Back, Edit, Stage, More actions on mobile', async () => {
    installMatchMedia();
    const user = userEvent.setup();
    renderHeader();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'More actions' })).toHaveFocus();
  });

  it('tabs Back, Stage, Edit, More actions on desktop', async () => {
    installDesktopLayout();
    const user = userEvent.setup();
    renderHeader();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'More actions' })).toHaveFocus();
  });

  it('keeps the delete dialog open when the layout changes across 768 px', async () => {
    const media = installMatchMedia();
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(
      screen.getByRole('dialog', { name: 'Delete this application?' }),
    ).toBeInTheDocument();

    act(() => {
      media.setMatch(DESKTOP_QUERY, true);
    });

    expect(
      screen.getByRole('dialog', { name: 'Delete this application?' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(1);
  });
});
