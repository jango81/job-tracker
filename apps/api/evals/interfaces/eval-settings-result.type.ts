import type { EvalSettings } from './eval-settings.interface.js';

/** Either the settings, or the message that says what is missing. The message never holds a value. */
export type EvalSettingsResult =
  | { readonly ok: true; readonly settings: EvalSettings }
  | { readonly ok: false; readonly message: string };
