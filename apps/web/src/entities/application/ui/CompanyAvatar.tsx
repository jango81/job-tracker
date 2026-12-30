import { useState } from 'react';
import { getInitials } from '@/shared/lib';
import styles from './CompanyAvatar.module.css';

export interface CompanyAvatarProps {
  company: string;
  /** The key of the stored company logo, or null when there is none. */
  logoKey: string | null;
  /** The size, frame and initials styling, which differ between the places that show the avatar. */
  className?: string;
}

/**
 * The company logo, or the company initials when there is no logo or it cannot be loaded.
 * Decorative: the company name next to it carries the meaning.
 */
export function CompanyAvatar({
  company,
  logoKey,
  className,
}: CompanyAvatarProps) {
  // The key that failed, not a flag, so a changed key is tried again.
  const [failedKey, setFailedKey] = useState<string | null>(null);

  return (
    <span
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      {logoKey !== null && logoKey !== failedKey ? (
        <img
          // A new element per key, so a late error of the previous image is not taken for this one.
          key={logoKey}
          src={`/logos/${logoKey}`}
          alt=""
          loading="lazy"
          draggable={false}
          className={styles.image}
          onError={() => setFailedKey(logoKey)}
        />
      ) : (
        getInitials(company)
      )}
    </span>
  );
}
