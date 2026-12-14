import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderRoutes } from '../../../../test/render';
import { ButtonLink } from './ButtonLink';

function Home() {
  return <ButtonLink to="/applications/new">New application</ButtonLink>;
}

describe('ButtonLink', () => {
  it('is a link to its destination, styled as a primary button by default', () => {
    renderRoutes([{ path: '/', Component: Home }]);

    const link = screen.getByRole('link', { name: 'New application' });
    expect(link).toHaveAttribute('href', '/applications/new');
    expect(link).toHaveAttribute('data-variant', 'primary');
  });

  it('navigates to its destination when clicked', async () => {
    const user = userEvent.setup();
    renderRoutes([
      { path: '/', Component: Home },
      { path: '/applications/new', Component: () => <p>New form</p> },
    ]);

    await user.click(screen.getByRole('link', { name: 'New application' }));

    expect(await screen.findByText('New form')).toBeInTheDocument();
  });
});
