import { Building2, FileText, Globe, Hourglass, List } from 'lucide-react';
import { useEffect, useState } from 'react';
import styles from './AutofillStatus.module.css';

const STEP_MS = 1600;

const STEPS = [
  { text: 'Opening the page…', Icon: Globe },
  { text: 'Reading the job ad…', Icon: FileText },
  { text: 'Finding the company and role…', Icon: Building2 },
  { text: 'Summing up stack, location and salary…', Icon: List },
  { text: 'Almost done…', Icon: Hourglass },
] as const;

/**
 * The waiting block. The step texts move on by time and stop at the last one. They are hidden from
 * screen readers, which hear only the start and the end.
 */
export function AutofillLoading() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setStep((current) => Math.min(current + 1, STEPS.length - 1)),
      STEP_MS,
    );
    return () => clearInterval(timer);
  }, []);
  const { text, Icon } = STEPS[step] ?? STEPS[0];

  return (
    <div className={styles.loading}>
      <span className={styles.ring} aria-hidden="true">
        <svg className={styles.spin} viewBox="0 0 36 36" fill="none">
          <circle className={styles.track} cx="18" cy="18" r="16" />
          <circle className={styles.arc} cx="18" cy="18" r="16" />
        </svg>
        <Icon key={step} className={styles.stepIcon} size={18} />
      </span>
      <span className={styles.body}>
        <span className={styles.stepLine} aria-hidden="true">
          <span key={step} className={styles.stepText}>
            {text}
          </span>
        </span>
        <span className={styles.small}>You can keep filling in the form.</span>
      </span>
    </div>
  );
}
