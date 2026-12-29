import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Pencil } from 'lucide-react';
import { Button, VisuallyHidden } from '@/shared/ui';
import { isNotesUnchanged, toNotesValue } from '../model/notes-draft';
import { FormattedNotes } from './FormattedNotes';
import { NotesEditor } from './NotesEditor';
import styles from './NotesCard.module.css';

export interface NotesCardProps {
  /** The notes as the API sends them (raw text with its markers), or null when none are saved. */
  notes: string | null;
  /** The text of the polite live region. */
  announcement: string;
  /** Saves the notes (null clears them); the text is the announcement. The editor has closed already. */
  onSave: (notes: string | null, announcement: string) => void;
}

/**
 * The notes of the application: the text with its bold labels and lists, or a note that none are
 * saved. The edit button opens an inline editor with the raw text in its place; Save, Ctrl + Enter,
 * Cancel and Escape close it. Every close puts the focus on the edit button, which is mounted again
 * by then.
 */
export function NotesCard({ notes, announcement, onSave }: NotesCardProps) {
  const headingId = useId();
  const openRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);

  // The editor and the button trade places in one commit, so the button is back before the focus moves.
  function close() {
    flushSync(() => setEditing(false));
    openRef.current?.focus();
  }

  function finish(draft: string) {
    // A save that changes nothing sends nothing and says nothing: it only closes the editor.
    if (isNotesUnchanged(draft, notes)) {
      close();
      return;
    }
    const value = toNotesValue(draft);
    close();
    onSave(value, value === null ? 'Notes cleared.' : 'Notes saved.');
  }

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          Notes
        </h2>
        {editing ? (
          <span className={styles.editingTag}>
            <span aria-hidden="true" className={styles.dot} />
            Editing
          </span>
        ) : (
          <Button
            ref={openRef}
            variant="ghost"
            className={styles.open}
            onClick={() => setEditing(true)}
          >
            <Pencil size={15} aria-hidden="true" />
            {notes === null ? 'Add notes' : 'Edit notes'}
          </Button>
        )}
      </div>

      {editing ? (
        <NotesEditor
          initial={notes ?? ''}
          onSubmitDraft={finish}
          onCancel={close}
        />
      ) : notes === null ? (
        <p className={styles.empty}>No notes yet.</p>
      ) : (
        <FormattedNotes notes={notes} />
      )}

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>
    </section>
  );
}
