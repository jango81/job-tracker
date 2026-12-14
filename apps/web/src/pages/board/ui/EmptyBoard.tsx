import { Kanban } from 'lucide-react';
import { useId } from 'react';
import { ButtonLink } from '@/shared/ui';
import styles from './EmptyBoard.module.css';

/**
 * The panel above the stage columns when the board holds no application. The columns stay, so the
 * empty board shows where a new application lands.
 */
export function EmptyBoard() {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <div className={styles.tile} aria-hidden="true">
        <Kanban size={40} strokeWidth={1.6} />
      </div>
      <div className={styles.text}>
        <h2 id={titleId} className={styles.title}>
          Start your search
        </h2>
        <p className={styles.body}>
          Add the first application you sent. It lands in Applied and moves
          through the stages from there.
        </p>
      </div>
      <ButtonLink to="/applications/new">Add application</ButtonLink>
    </section>
  );
}
