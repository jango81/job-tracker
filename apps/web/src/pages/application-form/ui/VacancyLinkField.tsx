import { Link, ScanText, X } from 'lucide-react';
import { useId, useRef } from 'react';
import type { FocusEvent, KeyboardEvent, RefObject } from 'react';
import { useWatch } from 'react-hook-form';
import type { Control, UseFormRegister } from 'react-hook-form';
import { Button, FormField, type FormFieldControlProps } from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';
import type { VacancyAutofill } from '../model/use-vacancy-autofill';
import { AutofillQuota } from './AutofillQuota';
import { AutofillStatus } from './AutofillStatus';
import styles from './VacancyLinkField.module.css';

interface VacancyLinkFieldProps {
  control: Control<ApplicationFormValues>;
  register: UseFormRegister<ApplicationFormValues>;
  error?: string;
  autofill: VacancyAutofill;
  /** True while the form is being saved: no autofill starts then. */
  locked: boolean;
  /** The action bar of the form: focus that moves there checks nothing. */
  footerRef: RefObject<HTMLElement | null>;
}

const PLAIN_HINT = 'Paste the link from the job ad so you can reopen it later.';
const EMPTY_HINT =
  'Paste the link from the job ad. Autofill can then fill in company, role and notes, and add the company logo.';
const READY_HINT =
  'Autofill reads the page, fills in company, role and notes, and adds the company logo if it finds one. The page text is sent to an external AI service. No application is saved until you add it to the board.';
const EXHAUSTED_HINT =
  'You can still fill in the form yourself and save it as usual.';

/**
 * The vacancy link. With autofill on it also has the Autofill button, the attempt counter and the
 * state of the last request; otherwise it is a plain optional field.
 */
export function VacancyLinkField({
  control,
  register,
  error,
  autofill,
  locked,
  footerRef,
}: VacancyLinkFieldProps) {
  const link = useWatch({ control, name: 'vacancyUrl' }).trim();
  const quotaId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { on, loading, quota, exhausted, unavailableToday } = autofill;
  const shownError = error ?? (on ? autofill.linkError : undefined);

  const registration = register('vacancyUrl', {
    onChange: autofill.onLinkChange,
  });
  const input = (fieldProps: FormFieldControlProps) => (
    <input
      {...fieldProps}
      {...registration}
      type="url"
      inputMode="url"
      autoComplete="off"
      spellCheck={false}
      placeholder="https://"
      className={styles.input}
      onKeyDown={on ? onKeyDown : undefined}
      onBlur={onBlur}
    />
  );

  function onBlur(event: FocusEvent<HTMLInputElement>) {
    void registration.onBlur(event);
    // An error shown now would shift the page before a press in the footer lands.
    if (footerRef.current?.contains(event.relatedTarget)) return;
    autofill.onLinkBlur();
  }

  // Enter runs autofill instead of saving the form.
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!locked) autofill.run();
  }

  if (!on) {
    return (
      <FormField label="Vacancy link" hint={PLAIN_HINT} error={shownError}>
        {input}
      </FormField>
    );
  }

  const unavailable =
    link === '' ||
    shownError !== undefined ||
    exhausted ||
    unavailableToday ||
    locked;
  const label = loading
    ? 'Cancel autofill'
    : exhausted
      ? 'Autofill, no autofills left today'
      : unavailableToday
        ? 'Autofill, unavailable today'
        : unavailable
          ? 'Autofill, not available yet'
          : 'Autofill from link';
  const Icon = loading ? X : ScanText;
  const hint =
    loading || unavailableToday || autofill.message || autofill.notice
      ? undefined
      : shownError !== undefined
        ? undefined
        : exhausted
          ? EXHAUSTED_HINT
          : link === ''
            ? EMPTY_HINT
            : READY_HINT;

  function onButtonClick() {
    if (loading) autofill.cancel();
    else if (!locked) autofill.run();
  }

  // "Try again" disappears when pressed, so it hands the focus to the Autofill button.
  function retry() {
    buttonRef.current?.focus();
    if (!locked) autofill.run();
  }

  // Undo disappears with the notice, so the focus goes to the Autofill button.
  function undo() {
    buttonRef.current?.focus();
    autofill.undo();
  }

  return (
    <FormField
      label="Vacancy link"
      hint={hint}
      error={shownError}
      labelAside={
        quota && !unavailableToday ? (
          <AutofillQuota id={quotaId} quota={quota} />
        ) : null
      }
      footer={
        <AutofillStatus autofill={autofill} onRetry={retry} onUndo={undo} />
      }
    >
      {(fieldProps) => (
        <div className={styles.row}>
          <div className={styles.inputCell}>
            <Link className={styles.linkIcon} size={18} aria-hidden="true" />
            {input(fieldProps)}
          </div>
          <Button
            ref={buttonRef}
            variant="secondary"
            className={styles.button}
            aria-label={label}
            aria-disabled={(!loading && unavailable) || undefined}
            aria-describedby={exhausted ? quotaId : undefined}
            onClick={onButtonClick}
          >
            <Icon size={18} aria-hidden="true" />
            {loading ? 'Cancel' : 'Autofill'}
          </Button>
        </div>
      )}
    </FormField>
  );
}
