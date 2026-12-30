import { useState } from 'react';
import { getInitials } from '@/shared/lib';
import styles from './CompanyAvatar.module.css';

interface CompanyAvatarProps {
  /** The company name. The initials are made from it when there is no logo to show. */
  company: string;
  /** The logo's public address from the API, or `null` when the application has no logo. */
  logoUrl: string | null;
  /** The box of the avatar in its context: its size, shape, border and text style. */
  className?: string;
}

/**
 * The company logo in a box, or the company's initials when there is no logo or the logo does not load.
 * The image is decorative: the company name is text next to it, so the whole avatar is hidden from
 * assistive technology. The failed address is kept in state, not a flag, so a different address is
 * tried again on its own.
 */
export function CompanyAvatar({
  company,
  logoUrl,
  className,
}: CompanyAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <span
      aria-hidden="true"
      className={[className, styles.avatar].filter(Boolean).join(' ')}
    >
      {logoUrl !== null && logoUrl !== failedUrl ? (
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          // The bucket is public and needs no referrer, so the page address is not sent to it.
          referrerPolicy="no-referrer"
          // A native image drag would take the pointer from dnd kit, so the logo is never a drag source.
          draggable={false}
          className={styles.logo}
          onError={() => setFailedUrl(logoUrl)}
        />
      ) : (
        getInitials(company)
      )}
    </span>
  );
}
