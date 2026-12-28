import { Info } from 'lucide-react';
import type { FormFieldProps } from '@/shared/ui';
import type { AutofillField } from '../model/autofill-draft';
import type { VacancyAutofill } from '../model/use-vacancy-autofill';
import styles from './AutofillMarks.module.css';
import { AutofillSuggestion } from './AutofillSuggestion';
import { AutofillTag } from './AutofillTag';

/** What autofill adds to the `FormField` of one field: the tag, the notes and their ids. */
export function autofillFieldProps(
  autofill: VacancyAutofill,
  field: AutofillField,
): Pick<FormFieldProps, 'labelAside' | 'describedBy' | 'footer'> {
  const { tagged, missing, suggestion } = autofill.marks[field];
  const tagId = `autofill-${field}-tag`;
  const missingId = `autofill-${field}-missing`;
  const suggestionId = `autofill-${field}-suggestion`;
  const hasSuggestion = suggestion !== undefined;

  return {
    // `null`, not absent, while autofill is on: the label line keeps its place when a tag appears.
    labelAside: !autofill.on ? undefined : tagged ? (
      <AutofillTag id={tagId} kind="fromLink" />
    ) : missing ? (
      <AutofillTag id={tagId} kind="notFound" />
    ) : null,
    describedBy:
      [
        tagged ? tagId : null,
        missing ? missingId : null,
        hasSuggestion ? suggestionId : null,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
    footer: (
      <>
        {missing ? (
          <p id={missingId} className={styles.missing}>
            <Info size={14} aria-hidden="true" />
            Not found on the page. Add it yourself.
          </p>
        ) : null}
        {hasSuggestion ? (
          <AutofillSuggestion
            field={field}
            textId={suggestionId}
            value={suggestion}
            onUse={() => autofill.takeSuggestion(field)}
            onKeep={() => autofill.keepMine(field)}
          />
        ) : null}
      </>
    ),
  };
}
