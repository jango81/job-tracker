import { useCallback, useState } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { ApplicationFormValues } from './application-form.schema';
import { companyMatches } from './company-match';
import type { DraftLogo } from './use-vacancy-autofill';

/** The saved logo of an application: its public address, and the company it was saved for. */
export interface SavedLogo {
  logoUrl: string;
  company: string;
}

interface Options {
  form: UseFormReturn<ApplicationFormValues>;
  /** The draft logo of the create form, from the autofill. `null` in the edit form. */
  draftLogo: DraftLogo | null;
  /** Removes the draft logo. */
  removeDraftLogo: () => void;
  /** The saved logo of the edit form. `null` in the create form or when the application has none. */
  savedLogo: SavedLogo | null;
}

/**
 * The company logo of the form. A logo applies only while the Company field names the company it was
 * matched to, the same rule the API uses on save, so nothing is stored for the display: the form derives
 * what to show and what to send. Removing a logo hides it and moves the focus to Company.
 */
export function useCompanyLogo({
  form,
  draftLogo,
  removeDraftLogo,
  savedLogo,
}: Options) {
  const company = useWatch({ control: form.control, name: 'company' });
  const [savedRemoved, setSavedRemoved] = useState(false);

  const shownDraft =
    draftLogo !== null && companyMatches(company, draftLogo.company)
      ? draftLogo
      : null;
  const shownSaved =
    savedLogo !== null &&
    !savedRemoved &&
    companyMatches(company, savedLogo.company)
      ? savedLogo
      : null;

  const focusCompany = useCallback(() => {
    form.setFocus('company');
  }, [form]);

  const removeLogo = useCallback(() => {
    if (savedLogo !== null) {
      setSavedRemoved(true);
    } else {
      removeDraftLogo();
    }
    focusCompany();
  }, [savedLogo, removeDraftLogo, focusCompany]);

  return {
    /** The Company field's value: the logo's company check and the tile's initials. */
    company,
    /** The address to show, or `null` when no logo applies (no tile and no gap). */
    logoUrl: shownDraft?.dataUrl ?? shownSaved?.logoUrl ?? null,
    /** The draft id to send on create. Sent only while a draft logo shows. */
    draftId: shownDraft?.draftId ?? null,
    /** Whether the user removed the saved logo. The edit save then sends `logoUrl: null`. */
    savedRemoved: savedLogo !== null && savedRemoved,
    removeLogo,
    focusCompany,
  };
}
