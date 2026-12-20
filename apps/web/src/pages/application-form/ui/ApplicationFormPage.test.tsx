import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildApplication,
  applicationReturns,
} from '../../../../test/msw/handlers/application';
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationFormPage } from './ApplicationFormPage';

const EDIT_PATH = '/applications/5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b/edit';

function renderFormAt(path: string) {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/new',
        element: <ApplicationFormPage mode="create" />,
      },
      {
        path: '/applications/:id/edit',
        element: <ApplicationFormPage mode="edit" />,
      },
    ],
    { initialEntries: [path] },
  );
}

describe('ApplicationFormPage on desktop', () => {
  beforeEach(() => {
    // The edit page loads the application; the Close and Cancel targets come from its stage.
    server.use(
      applicationReturns(
        buildApplication({
          id: '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b',
          status: 'applied',
        }),
      ),
    );
    installDesktopLayout();
  });

  it.each([
    { where: 'create', path: '/applications/new', title: 'New application' },
    { where: 'edit', path: EDIT_PATH, title: 'Edit application' },
  ])('shows the $where title', async ({ path, title }) => {
    renderFormAt(path);

    expect(
      await screen.findByRole('heading', { level: 1, name: title }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Fields marked * are required.'),
    ).toBeInTheDocument();
  });

  it('shows a Close icon link and a Cancel button, both to the board', async () => {
    renderFormAt('/applications/new');

    expect(await screen.findByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('returns to the board when Close is pressed', async () => {
    const user = userEvent.setup();
    renderFormAt('/applications/new');

    await user.click(await screen.findByRole('link', { name: 'Close' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
  });

  it('keeps the stage of a new application when it returns to the board', async () => {
    renderFormAt('/applications/new?stage=interview');

    expect(await screen.findByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      '/?stage=interview',
    );
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/?stage=interview',
    );
  });

  it('falls back to the plain board for an unknown stage', async () => {
    renderFormAt('/applications/new?stage=bogus');

    expect(await screen.findByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('returns an edit to the plain board', async () => {
    renderFormAt(EDIT_PATH);

    expect(await screen.findByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});

describe('ApplicationFormPage on mobile', () => {
  it('shows a header row with Cancel and the centered title, and no Close', async () => {
    renderFormAt('/applications/new?stage=offer');

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'New application',
    });
    const header = heading.closest('header');
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).getByRole('link', { name: 'Cancel' }),
    ).toHaveAttribute('href', '/?stage=offer');
    expect(
      screen.queryByRole('link', { name: 'Close' }),
    ).not.toBeInTheDocument();
  });

  it('does not show the required-fields note', async () => {
    renderFormAt('/applications/new');

    await screen.findByRole('heading', { level: 1, name: 'New application' });
    expect(
      screen.queryByText('Fields marked * are required.'),
    ).not.toBeInTheDocument();
  });
});
