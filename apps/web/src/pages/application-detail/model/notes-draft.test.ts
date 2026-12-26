import { describe, expect, it } from 'vitest';
import {
  isNotesUnchanged,
  notesEditorCounter,
  notesEditorKeyAction,
  toNotesValue,
  type NotesKeyEvent,
} from './notes-draft';

function key(overrides: Partial<NotesKeyEvent> = {}): NotesKeyEvent {
  return {
    key: 'a',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    isComposing: false,
    ...overrides,
  };
}

describe('toNotesValue', () => {
  it('sends an empty draft as no notes', () => {
    expect(toNotesValue('')).toBeNull();
  });

  it('sends a whitespace-only draft as no notes', () => {
    expect(toNotesValue('   \n\t ')).toBeNull();
  });

  it('keeps the text as typed, with its leading and trailing line breaks and tabs', () => {
    expect(toNotesValue('\n  Call on Friday\t\n')).toBe(
      '\n  Call on Friday\t\n',
    );
  });
});

describe('isNotesUnchanged', () => {
  it('counts a blank draft and no notes as unchanged', () => {
    expect(isNotesUnchanged('  ', null)).toBe(true);
  });

  it('counts the same text as unchanged', () => {
    expect(isNotesUnchanged('Prepare the case', 'Prepare the case')).toBe(true);
  });

  it('counts a changed text, a whitespace change and a new text as changed', () => {
    expect(isNotesUnchanged('Prepare the case!', 'Prepare the case')).toBe(
      false,
    );
    expect(isNotesUnchanged('Prepare the case ', 'Prepare the case')).toBe(
      false,
    );
    expect(isNotesUnchanged('Prepare', null)).toBe(false);
  });
});

describe('notesEditorCounter', () => {
  it('counts an empty draft as 0 of 10000', () => {
    expect(notesEditorCounter('')).toStrictEqual({
      text: '0 / 10000 · Ctrl + Enter to save · Esc to cancel',
      over: false,
    });
  });

  it('is not over the limit at 9999 and 10000 characters', () => {
    expect(notesEditorCounter('a'.repeat(9999)).over).toBe(false);
    expect(notesEditorCounter('a'.repeat(10000))).toStrictEqual({
      text: '10000 / 10000 · Ctrl + Enter to save · Esc to cancel',
      over: false,
    });
  });

  it('is over the limit at 10001 characters', () => {
    expect(notesEditorCounter('a'.repeat(10001))).toStrictEqual({
      text: '10001 / 10000 · Ctrl + Enter to save · Esc to cancel',
      over: true,
    });
  });

  it('counts an emoji as one character', () => {
    expect(notesEditorCounter('😀'.repeat(10000)).over).toBe(false);
    expect(notesEditorCounter('😀'.repeat(10001)).over).toBe(true);
  });
});

describe('notesEditorKeyAction', () => {
  it('saves on Ctrl + Enter', () => {
    expect(notesEditorKeyAction(key({ key: 'Enter', ctrlKey: true }))).toBe(
      'save',
    );
  });

  it('saves on Cmd (Meta) + Enter', () => {
    expect(notesEditorKeyAction(key({ key: 'Enter', metaKey: true }))).toBe(
      'save',
    );
  });

  it('leaves Enter and Shift + Enter to the textarea, a line break', () => {
    expect(notesEditorKeyAction(key({ key: 'Enter' }))).toBeNull();
    expect(
      notesEditorKeyAction(key({ key: 'Enter', shiftKey: true })),
    ).toBeNull();
  });

  it('leaves Ctrl + Shift + Enter and Ctrl + Alt + Enter alone', () => {
    expect(
      notesEditorKeyAction(
        key({ key: 'Enter', ctrlKey: true, shiftKey: true }),
      ),
    ).toBeNull();
    expect(
      notesEditorKeyAction(key({ key: 'Enter', ctrlKey: true, altKey: true })),
    ).toBeNull();
  });

  it('cancels on Escape', () => {
    expect(notesEditorKeyAction(key({ key: 'Escape' }))).toBe('cancel');
  });

  it('does nothing for other keys', () => {
    expect(notesEditorKeyAction(key({ key: 'a', ctrlKey: true }))).toBeNull();
  });

  it('does nothing while an input method is composing text, Enter and Escape alike', () => {
    expect(
      notesEditorKeyAction(
        key({ key: 'Enter', ctrlKey: true, isComposing: true }),
      ),
    ).toBeNull();
    expect(
      notesEditorKeyAction(key({ key: 'Escape', isComposing: true })),
    ).toBeNull();
  });
});
