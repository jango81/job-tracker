import { CircleCheck } from 'lucide-react';
import { Button } from '@/shared/ui';
import styles from './AutofillStatus.module.css';

export interface AutofillNoticeProps {
  text: string;
  onUndo: () => void;
}

/** What the last autofill did, with Undo. */
export function AutofillNotice({ text, onUndo }: AutofillNoticeProps) {
  return (
    <div className={styles.notice}>
      <CircleCheck className={styles.noticeIcon} size={20} aria-hidden="true" />
      <span className={styles.noticeText}>{text}</span>
      <Button variant="ghost" className={styles.action} onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}
