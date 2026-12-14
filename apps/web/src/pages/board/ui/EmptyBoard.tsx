import { Kanban } from 'lucide-react';
import { useId } from 'react';
import { ButtonLink } from '@/shared/ui';
import styles from './EmptyBoard.module.css';

/**
 * The start panel of a board with no application. On desktop it sits above the six stage columns,
 * which stay so the empty board shows where a new application lands. On mobile it is the content of
 * the open stage's panel, in place of that stage's cards.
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
