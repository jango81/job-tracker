import type { AutofillMessageKind } from './autofill-failure';
import type { AutofillField } from './autofill-draft';

/** The texts of autofill, word for word from the design (`AutofillSpec`). */

export interface AutofillMessageCopy {
  title: string;
  text: string;
  canRetry: boolean;
  /** Whether "This didn't use an autofill." is shown when the counter did not go down. */
  mayBeFree: boolean;
}

export const AUTOFILL_MESSAGES: Record<
  AutofillMessageKind,
  AutofillMessageCopy
> = {
  unreadable: {
    title: 'We couldn’t read this page',
    text: 'Some sites, like LinkedIn, don’t let us read their job ads. Fill in the fields yourself, or try the link from the company’s careers page.',
    canRetry: false,
    mayBeFree: true,
  },
  noSingleAd: {
    title: 'No single job ad on this page',
    text: 'The ad may be removed, or the page lists several jobs. Paste the link to the ad itself, or fill in the fields yourself.',
    canRetry: false,
    mayBeFree: false,
  },
  tooMany: {
    title: 'Too many tries in a row',
    text: 'Wait a minute, then try again. You can keep filling in the form.',
    canRetry: true,
    mayBeFree: true,
  },
  failed: {
    title: 'Autofill didn’t work this time',
    text: 'Something went wrong on our side. Try again, or fill in the fields yourself.',
    canRetry: true,
    mayBeFree: true,
  },
  offline: {
    title: 'We didn’t get an answer',
    text: 'Check your connection and try again, or fill in the fields yourself.',
    canRetry: true,
    mayBeFree: false,
  },
};

/** The API refused a link the form accepted. */
export const INVALID_LINK_MESSAGE =
  'Enter a full link that starts with https://';
export const NOT_USED_NOTE = 'This didn’t use an autofill.';
/** In the notice when a result brings a new company logo. */
export const LOGO_ADDED_TEXT = 'Added the company logo.';
/** Added to the notice when the API had to leave some facts out of the notes. */
export const NOTES_SHORTENED_TEXT =
  'Some details didn’t fit in Notes. Check the vacancy page for the rest.';

const UNUSED = 'This didn’t use an autofill. ';

/** What a screen reader hears for a failure; `free` adds that no attempt was used. */
export function failureAnnouncement(
  kind: AutofillMessageKind,
  free: boolean,
): string {
  const unused = free ? UNUSED : '';
  switch (kind) {
    case 'unreadable':
      return `Autofill couldn’t read this page. ${unused}Fill in the fields yourself, or try the link from the company’s careers page.`;
    case 'noSingleAd':
      return 'Autofill found no single job ad on this page. Paste the link to the ad itself, or fill in the fields yourself.';
    case 'tooMany':
      return `Too many autofill tries in a row. ${unused}Wait a minute, then try again.`;
    case 'failed':
      return `Autofill didn’t work this time. ${unused}Try again, or fill in the fields yourself.`;
    case 'offline':
      return 'Autofill didn’t get an answer. Check your connection and try again, or fill in the fields yourself.';
  }
}

export const STARTED_ANNOUNCEMENT =
  'Autofill started. Reading the page. You can keep editing the form.';
export const CANCELLED_ANNOUNCEMENT = 'Autofill cancelled.';
export const UNDONE_ANNOUNCEMENT = 'Autofill undone.';
export const UNAVAILABLE_TODAY_TITLE = 'Autofill is unavailable today';
export const UNAVAILABLE_TODAY_TEXT = 'Fill in the details yourself.';

export const FIELD_NAMES: Record<AutofillField, string> = {
  company: 'Company',
  role: 'Role',
  notes: 'Notes',
};
