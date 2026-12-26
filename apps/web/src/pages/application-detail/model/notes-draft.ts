import {
  APPLICATION_LIMITS,
  countNotesCharacters,
} from '@/entities/application';

/**
 * The notes a draft saves: blank text (empty or whitespace only) is no notes, `null`. Any other draft
 * is sent exactly as typed, so line breaks at the start or end and tabs are kept.
 */
export function toNotesValue(draft: string): string | null {
  return draft.trim() === '' ? null : draft;
}

/**
 * Whether saving the draft changes nothing: blank text and no notes are the same, so `null` and blank
 * are equal.
 */
export function isNotesUnchanged(
  draft: string,
  current: string | null,
): boolean {
  return toNotesValue(draft) === current;
}

export interface NotesEditorCounter {
  /** The count of the draft, with the limit and the keyboard hints. */
  text: string;
  /** Whether the draft is over the limit. */
  over: boolean;
}

/** The counter line under the textarea. Characters are code points, as the API counts them. */
export function notesEditorCounter(draft: string): NotesEditorCounter {
  const count = countNotesCharacters(draft);
  return {
    text: `${count} / ${APPLICATION_LIMITS.notesMax} · Ctrl + Enter to save · Esc to cancel`,
    over: count > APPLICATION_LIMITS.notesMax,
  };
}

/** The keyboard fields of a key event that the rule reads. */
export interface NotesKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  /** `nativeEvent.isComposing`: an input method is still composing text. */
  isComposing: boolean;
}

export type NotesEditorKeyAction = 'save' | 'cancel' | null;

/**
 * What a key does in the notes editor. Ctrl or Cmd with Enter saves; Escape cancels. Enter alone and
 * Shift+Enter keep their normal line break. Nothing happens while an input method is composing text.
 */
export function notesEditorKeyAction(
  event: NotesKeyEvent,
): NotesEditorKeyAction {
  if (event.isComposing) return null;
  if (event.key === 'Escape') return 'cancel';
  const saveChord = event.ctrlKey || event.metaKey;
  if (event.key === 'Enter' && saveChord && !event.shiftKey && !event.altKey) {
    return 'save';
  }
  return null;
}
