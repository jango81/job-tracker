import { applicationWriteKeys } from '@/entities/application';
import {
  useSaveApplicationFields,
  type FieldsSave,
  type SaveFieldsConfig,
  type SavePatch,
} from './use-save-application-fields';

export type NextStepPatch = SavePatch<'nextStepAt' | 'nextStepLabel'>;

export type NextStepSave = FieldsSave<'nextStepAt' | 'nextStepLabel'>;

const NEXT_STEP_SAVE: SaveFieldsConfig<'nextStepAt' | 'nextStepLabel'> = {
  mutationKey: applicationWriteKeys.nextStep,
  fields: ['nextStepAt', 'nextStepLabel'],
  failedTitle: "Couldn't save the next step.",
  failedMessage: 'The save failed, so the next step is back as it was.',
  logEvent: 'next step save failed',
};

/**
 * Saves the next step of one application (`PATCH` with only the next step fields). The save is
 * optimistic: the detail and its board card show the new fields at once, and a failure puts back only
 * the fields this save sent, so a stage move made meanwhile stays as it is. The rules are shared with
 * the other field saves (`useSaveApplicationFields`).
 */
export function useSaveNextStep(applicationId: string): NextStepSave {
  return useSaveApplicationFields(applicationId, NEXT_STEP_SAVE);
}
