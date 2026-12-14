import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildUser } from '../../../../test/msw/handlers/auth';
import { SessionUser } from './SessionUser';

describe('SessionUser', () => {
  it('shows the email of the account', () => {
    render(<SessionUser user={buildUser({ email: 'jane.doe@example.com' })} />);

    expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
  });

  it('exposes the full email as a tooltip, because the sidebar truncates long addresses', () => {
    render(<SessionUser user={buildUser({ email: 'jane.doe@example.com' })} />);

    expect(screen.getByText('jane.doe@example.com')).toHaveAttribute(
      'title',
      'jane.doe@example.com',
    );
  });

  it('shows the first letter of the email in an avatar that assistive technology skips', () => {
    render(<SessionUser user={buildUser({ email: 'jane.doe@example.com' })} />);

    expect(screen.getByText('J')).toHaveAttribute('aria-hidden', 'true');
  });
});
