import { applicationWriteKeys } from '@/entities/application';
import {
  useSaveApplicationFields,
  type FieldsSave,
  type SaveFieldsConfig,
  type SavePatch,
} from './use-save-application-fields';

export type NotesPatch = SavePatch<'notes'>;

export type NotesSave = FieldsSave<'notes'>;

const NOTES_SAVE: SaveFieldsConfig<'notes'> = {
  mutationKey: applicationWriteKeys.notes,
  fields: ['notes'],
  failedTitle: "Couldn't save the notes.",
  failedMessage: 'The save failed, so the notes are back as they were.',
  logEvent: 'notes save failed',
  // Retry still holds the typed text, and the editor is closed: the toast stays until it is dismissed.
  failureToastDuration: Infinity,
};

/**
 * Saves the notes of one application (`PATCH` with only `notes`). The save is optimistic and shares
 * the rules of the other field saves (`useSaveApplicationFields`): a failure puts the old notes back,
 * and the board card does not hold the notes.
 */
export function useSaveNotes(applicationId: string): NotesSave {
  return useSaveApplicationFields(applicationId, NOTES_SAVE);
}
