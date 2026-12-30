import { CompanyAvatar } from '@/entities/application';
import { Button } from '@/shared/ui';
import styles from './CompanyLogoPreview.module.css';

export interface CompanyLogoPreviewProps {
  /** The company named in the Company field. The initials show if the logo does not load. */
  company: string;
  /** The logo's address: a data URL of a draft, or the saved logo's public address. */
  logoUrl: string;
  onRemove: () => void;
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
}: CompanyLogoPreviewProps) {
  return (
    <div className={styles.root}>
      <CompanyAvatar
        company={company}
        logoUrl={logoUrl}
        className={styles.tile}
      />
      <Button variant="ghost" onClick={onRemove}>
        Remove logo
      </Button>
    </div>
  );
}
