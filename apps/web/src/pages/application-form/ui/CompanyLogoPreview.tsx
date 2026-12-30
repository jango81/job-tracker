import { useLayoutEffect, useRef } from 'react';
import { CompanyAvatar } from '@/entities/application';
import { Button } from '@/shared/ui';
import styles from './CompanyLogoPreview.module.css';

export interface CompanyLogoPreviewProps {
  /** The company named in the Company field. The initials show if the logo does not load. */
  company: string;
  /** The logo's address: a data URL of a draft, or the saved logo's public address. */
  logoUrl: string;
  onRemove: () => void;
  /** Called when the button had the focus and is removed without a click, so the focus goes somewhere. */
  onFocusLost: () => void;
}

/**
 * The logo under the Company field, with the button that removes it. The tile is decorative: the
 * Company field names the company. The parent renders this only while a logo applies, so there is no
 * empty space when there is none.
 */
export function CompanyLogoPreview({
  company,
  logoUrl,
  onRemove,
  onFocusLost,
}: CompanyLogoPreviewProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const onFocusLostRef = useRef(onFocusLost);
  useLayoutEffect(() => {
    onFocusLostRef.current = onFocusLost;
  });
  // React runs this cleanup before it removes the button, so the focus is still on it when it had it.
  // A click on the button moves the focus to Company first, so only a removal without a click lands here.
  useLayoutEffect(
    () => () => {
      if (document.activeElement === buttonRef.current) {
        onFocusLostRef.current();
      }
    },
    [],
  );

  return (
    <div className={styles.root}>
      <CompanyAvatar
        company={company}
        logoUrl={logoUrl}
        className={styles.tile}
      />
      <Button ref={buttonRef} variant="ghost" onClick={onRemove}>
        Remove logo
      </Button>
    </div>
  );
}
