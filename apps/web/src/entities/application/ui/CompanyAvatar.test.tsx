import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CompanyAvatar } from './CompanyAvatar';

const KEY = '0123456789abcdef'.repeat(4);
const OTHER_KEY = 'fedcba9876543210'.repeat(4);

// An image with an empty alt has the presentation role, and it sits in an aria-hidden frame.
function logo() {
  return screen.queryByRole('presentation', { hidden: true });
}

/** What the browser does for a missing logo: jsdom loads no images itself. */
function failToLoad() {
  const image = logo();
  if (image === null) throw new Error('No logo image');
  fireEvent.error(image);
}

describe('CompanyAvatar', () => {
  it('shows the logo from the same origin, loaded lazily and not draggable', () => {
    render(<CompanyAvatar company="Lumo Health" logoKey={KEY} />);

    expect(logo()).toHaveAttribute('src', `/logos/${KEY}`);
    expect(logo()).toHaveAttribute('alt', '');
    expect(logo()).toHaveAttribute('loading', 'lazy');
    expect(logo()).toHaveAttribute('draggable', 'false');
    expect(screen.queryByText('LH')).not.toBeInTheDocument();
  });

  it('shows the initials without a key', () => {
    render(<CompanyAvatar company="Lumo Health" logoKey={null} />);

    expect(screen.getByText('LH')).toHaveAttribute('aria-hidden', 'true');
    expect(logo()).not.toBeInTheDocument();
  });

  it('shows the initials when the logo cannot be loaded', () => {
    render(<CompanyAvatar company="Lumo Health" logoKey={KEY} />);

    failToLoad();

    expect(screen.getByText('LH')).toBeInTheDocument();
    expect(logo()).not.toBeInTheDocument();
  });

  it('tries a changed key again after a failed one', () => {
    const { rerender } = render(
      <CompanyAvatar company="Lumo Health" logoKey={KEY} />,
    );
    failToLoad();

    rerender(<CompanyAvatar company="Lumo Health" logoKey={OTHER_KEY} />);

    expect(logo()).toHaveAttribute('src', `/logos/${OTHER_KEY}`);
  });

  it('is hidden from assistive technology', () => {
    render(<CompanyAvatar company="Lumo Health" logoKey={KEY} />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });
});
