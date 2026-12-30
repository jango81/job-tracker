import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CompanyAvatar } from './CompanyAvatar';

const LOGO_URL = 'https://storage.example.com/company-logos/5f0c.webp';
const OTHER_LOGO_URL = 'https://storage.example.com/company-logos/9a1e.webp';

// The image is decorative (alt=""), so it has no role or name to find it by. Its wrapper is hidden from
// assistive technology, which is why the initials are read with getByText below.
function logoImage() {
  return screen.getByAltText('');
}

describe('CompanyAvatar', () => {
  it('shows the logo with an empty alt text, lazily, and not as a drag source', () => {
    render(
      <CompanyAvatar
        company="Lumo Health"
        logoUrl={LOGO_URL}
        className="box"
      />,
    );

    const image = logoImage();
    expect(image).toHaveAttribute('src', LOGO_URL);
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('draggable', 'false');
    // The bucket is public and needs no referrer; the page address is not sent to it.
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(screen.queryByText('LH')).not.toBeInTheDocument();
  });

  it('shows the initials of the company when there is no logo', () => {
    render(
      <CompanyAvatar company="Lumo Health" logoUrl={null} className="box" />,
    );

    expect(screen.getByText('LH')).toBeInTheDocument();
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
  });

  it('shows the initials when the logo fails to load', () => {
    render(
      <CompanyAvatar
        company="Lumo Health"
        logoUrl={LOGO_URL}
        className="box"
      />,
    );

    // jsdom never loads images, so the failure is the error event itself.
    fireEvent.error(logoImage());

    expect(screen.getByText('LH')).toBeInTheDocument();
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
  });

  it('tries a new logo address after the previous one failed', () => {
    const { rerender } = render(
      <CompanyAvatar
        company="Lumo Health"
        logoUrl={LOGO_URL}
        className="box"
      />,
    );
    fireEvent.error(logoImage());
    expect(screen.getByText('LH')).toBeInTheDocument();

    rerender(
      <CompanyAvatar
        company="Lumo Health"
        logoUrl={OTHER_LOGO_URL}
        className="box"
      />,
    );

    expect(logoImage()).toHaveAttribute('src', OTHER_LOGO_URL);
    expect(screen.queryByText('LH')).not.toBeInTheDocument();
  });

  it('goes back to the initials when the logo is removed', () => {
    const { rerender } = render(
      <CompanyAvatar
        company="Lumo Health"
        logoUrl={LOGO_URL}
        className="box"
      />,
    );

    rerender(
      <CompanyAvatar company="Lumo Health" logoUrl={null} className="box" />,
    );

    expect(screen.getByText('LH')).toBeInTheDocument();
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
  });
});
