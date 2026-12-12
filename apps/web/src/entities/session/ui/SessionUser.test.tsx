import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildUser } from '../../../../test/msw/handlers/auth';
import { SessionUser } from './SessionUser';

describe('SessionUser', () => {
  it('shows the email of the account', () => {
    render(<SessionUser user={buildUser({ email: 'jane.doe@example.com' })} />);

    expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
  });

  it('shows the first letter of the email in an avatar that assistive technology skips', () => {
    render(<SessionUser user={buildUser({ email: 'jane.doe@example.com' })} />);

    expect(screen.getByText('J')).toHaveAttribute('aria-hidden', 'true');
  });
});
