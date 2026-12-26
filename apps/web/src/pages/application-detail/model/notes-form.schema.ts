import { z } from 'zod';
import { notesSchema } from '@/entities/application';

/** The notes editor form: one draft, checked with the notes rule of the entity. */
export const notesFormSchema = z.object({ notes: notesSchema });

export type NotesFormValues = z.infer<typeof notesFormSchema>;
