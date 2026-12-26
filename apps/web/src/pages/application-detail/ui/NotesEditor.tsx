import { zodResolver } from '@hookform/resolvers/zod';
import type { BaseSyntheticEvent, KeyboardEvent } from 'react';
import { useEffect, useId, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { notesSchema } from '@/entities/application';
import { Button, VisuallyHidden } from '@/shared/ui';
import { notesEditorCounter, notesEditorKeyAction } from '../model/notes-draft';
import styles from './NotesEditor.module.css';

const notesFormSchema = z.object({ notes: notesSchema });
type NotesFormValues = z.infer<typeof notesFormSchema>;

export interface NotesEditorProps {
  /** The notes when the editor opens. The draft is local from here on, so a change under it keeps it. */
  initial: string;
  /** Called with a draft that passed the rule. The draft is not trimmed. */
  onSubmitDraft: (draft: string) => void;
  /** Called by Cancel, Escape. Nothing is sent. */
  onCancel: () => void;
}

/**
 * The textarea of the notes card. It is react-hook-form with the notes rule: a draft over the limit or
 * with hidden characters sends nothing, and the message shows under the field once a save was tried.
 * It takes the focus when it opens, with the caret at the end.
 */
export function NotesEditor({
  initial,
  onSubmitDraft,
  onCancel,
}: NotesEditorProps) {
  const textareaId = useId();
  const hintId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // A save sent before the card closes (Ctrl + Enter twice, a double click in one task) sends nothing.
  // The editor is mounted per opening, so the guard is fresh each time.
  const sent = useRef(false);

  const form = useForm<NotesFormValues>({
    resolver: zodResolver(notesFormSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: { notes: initial },
  });
  const field = form.register('notes');
  const draft = useWatch({ control: form.control, name: 'notes' });
  const counter = notesEditorCounter(draft);
  const error = form.formState.errors.notes?.message;

  useEffect(() => {
    const element = textareaRef.current;
    if (element === null) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);

  function sendDraft(values: NotesFormValues) {
    if (sent.current) return;
    sent.current = true;
    onSubmitDraft(values.notes);
  }

  function submit(event?: BaseSyntheticEvent) {
    return form.handleSubmit(sendDraft)(event);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const action = notesEditorKeyAction({
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      isComposing: event.nativeEvent.isComposing,
    });
    if (action === null) return;
    // The key is handled here: no line break, and no Escape that reaches an outer layer.
    event.preventDefault();
    event.stopPropagation();
    if (action === 'cancel') {
      onCancel();
      return;
    }
    void submit();
  }

  const describedBy =
    [hintId, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <label htmlFor={textareaId}>
        <VisuallyHidden>Notes</VisuallyHidden>
      </label>
      <textarea
        id={textareaId}
        rows={7}
        className={styles.textarea}
        placeholder="What you learned, what to prepare, questions to ask…"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...field}
        ref={(element) => {
          textareaRef.current = element;
          field.ref(element);
        }}
        onKeyDown={handleKeyDown}
      />
      {error ? (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <div className={styles.footer}>
        <p
          id={hintId}
          className={styles.hint}
          data-over={counter.over ? 'true' : undefined}
        >
          {counter.text}
        </p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            className={styles.button}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" className={styles.button}>
            Save notes
          </Button>
        </div>
      </div>
    </form>
  );
}
