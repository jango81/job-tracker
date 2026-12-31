import { type Control, useWatch } from 'react-hook-form';
import { CompanyAvatar } from '@/entities/application';
import { Button } from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';
import styles from './LogoPreview.module.css';

export interface LogoPreviewProps {
  control: Control<ApplicationFormValues>;
  onRemove: () => void;
}

/** The company logo the application will have, with a way to remove it. Nothing without a logo. */
export function LogoPreview({ control, onRemove }: LogoPreviewProps) {
  const logoKey = useWatch({ control, name: 'logoKey' });
  const company = useWatch({ control, name: 'company' });
  if (logoKey === null) return null;

  return (
    <div className={styles.preview}>
      <CompanyAvatar
        company={company}
        logoKey={logoKey}
        className={styles.avatar}
      />
      <span className={styles.label}>Company logo</span>
      {/* The attribute gives it the form's scroll margins, to stay clear of the sticky bars. */}
      <Button variant="ghost" onClick={onRemove} data-scroll-clear>
        Remove logo
      </Button>
    </div>
  );
}
