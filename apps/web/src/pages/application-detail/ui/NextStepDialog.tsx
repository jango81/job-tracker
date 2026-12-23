import { useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button, Dialog, FormField } from '@/shared/ui';
import {
  formatNextStepDateLine,
  fromDateTimeInputs,
  toDateTimeInputs,
} from '@/shared/lib';
import {
  addNextStepResolver,
  rescheduleResolver,
} from '../model/next-step-form.resolver';
import type { NextStepFormValues } from '../model/next-step-form.schema';
import { quickPicks, type QuickPick } from '../model/quick-picks';
import type { NextStepPatch } from '../model/use-save-next-step';
import styles from './NextStepDialog.module.css';

/**
 * Add next step: no next step yet, so a label is optional and a date is needed. Set date: a label is
 * there and has no date. Reschedule: a dated next step, which keeps its label.
 */
export type NextStepDialogMode = 'add' | 'set-date' | 'reschedule';

export interface NextStepDialogProps {
  mode: NextStepDialogMode;
  company: string;
  /** The values as they are now; read when the form is submitted, so an earlier change shows here. */
  current: { nextStepAt: string | null; nextStepLabel: string | null };
  onClose: () => void;
  /** Sends the save and sets the announcement. The dialog has already closed when it is called. */
  onSave: (patch: NextStepPatch, announcement: string) => void;
  /** Where the focus goes when the dialog closes. */
  onCloseAutoFocus: (event: Event) => void;
}

const TITLES: Record<NextStepDialogMode, string> = {
  add: 'Add next step',
  'set-date': 'Set next step date',
  reschedule: 'Reschedule next step',
};

const SUBMIT_LABELS: Record<NextStepDialogMode, string> = {
  add: 'Save next step',
  'set-date': 'Save date',
  reschedule: 'Save new time',
};

const FORM_ID = 'next-step-form';

/**
 * The dialog of the next step card. It is mounted only while it is open, so every opening starts from
 * the current values, with a fresh `now` for the quick picks. A submit closes it at once; an unchanged
 * submit closes it without a request.
 */
export function NextStepDialog({
  mode,
  company,
  current,
  onClose,
  onSave,
  onCloseAutoFocus,
}: NextStepDialogProps) {
  // Taken when the dialog opens: the picks and the chosen dates are local calendar days from it.
  const [now] = useState(() => new Date());
  const picks = useMemo(() => quickPicks(now), [now]);
  const currentDate =
    current.nextStepAt === null ? null : new Date(current.nextStepAt);
  const currentDateInputs =
    currentDate === null ? null : toDateTimeInputs(currentDate);

  const form = useForm<NextStepFormValues>({
    resolver: mode === 'add' ? addNextStepResolver : rescheduleResolver,
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: {
      nextStepLabel: '',
      nextStepDate:
        mode === 'reschedule' ? (currentDateInputs?.date ?? '') : '',
      nextStepTime:
        mode === 'reschedule' ? (currentDateInputs?.time ?? '') : '',
    },
  });
  const { errors } = form.formState;
  const chosenDate = useWatch({ control: form.control, name: 'nextStepDate' });

  // A synchronous guard: a second submit before the dialog closes (Enter twice, a double click in one
  // task) sends nothing. The dialog is mounted per opening, so the guard is fresh each time.
  const sent = useRef(false);
  const labelRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  function submit(values: NextStepFormValues) {
    if (sent.current) return;
    sent.current = true;
    const at = fromDateTimeInputs(values.nextStepDate, values.nextStepTime);
    // The schema has checked the date, so this is not reached with a value that does not parse.
    if (at === null) return;
    const label = values.nextStepLabel === '' ? null : values.nextStepLabel;
    const sameDate =
      current.nextStepAt !== null &&
      new Date(current.nextStepAt).getTime() === at.getTime();
    const sameLabel =
      mode !== 'add' || label === (current.nextStepLabel || null);
    onClose();
    if (sameDate && sameLabel) return;
    if (mode === 'add') {
      onSave(
        { nextStepAt: at.toISOString(), nextStepLabel: label },
        'Next step added.',
      );
    } else {
      onSave(
        { nextStepAt: at.toISOString() },
        `Next step moved to ${formatNextStepDateLine(at, now)}.`,
      );
    }
  }

  function choose(pick: QuickPick) {
    // A pick changes only the date, keeps the typed time and clears a date error.
    form.setValue('nextStepDate', pick.date, { shouldDirty: true });
    form.clearErrors('nextStepDate');
  }

  const dateField = form.register('nextStepDate');
  const timeField = form.register('nextStepTime');
  const labelField = form.register('nextStepLabel');

  return (
    <Dialog
      title={TITLES[mode]}
      description={company}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      initialFocusRef={mode === 'add' ? labelRef : dateRef}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <div className={styles.footer}>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} variant="primary">
            {SUBMIT_LABELS[mode]}
          </Button>
        </div>
      }
    >
      <form
        id={FORM_ID}
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit(submit)(event);
        }}
      >
        {mode === 'reschedule' && currentDate !== null ? (
          <div className={styles.currently}>
            <span className={styles.currentlyLabel}>Currently</span>
            <span className={styles.currentlyValue}>
              {formatNextStepDateLine(currentDate, now)}
            </span>
          </div>
        ) : null}

        <div role="group" aria-label="Quick pick" className={styles.picks}>
          <span className={styles.picksLabel}>Quick pick</span>
          {picks.map((pick) => (
            <Button
              key={pick.id}
              variant="secondary"
              className={styles.pick}
              aria-pressed={chosenDate === pick.date}
              onClick={() => choose(pick)}
            >
              {pick.label}
            </Button>
          ))}
        </div>

        {mode === 'add' ? (
          <FormField label="Next step" error={errors.nextStepLabel?.message}>
            {(fieldProps) => (
              <input
                {...fieldProps}
                {...labelField}
                ref={(element) => {
                  labelRef.current = element;
                  labelField.ref(element);
                }}
              />
            )}
          </FormField>
        ) : null}

        <div className={styles.row}>
          <FormField label="Date" required error={errors.nextStepDate?.message}>
            {(fieldProps) => (
              <input
                {...fieldProps}
                {...dateField}
                ref={(element) => {
                  dateRef.current = element;
                  dateField.ref(element);
                }}
                type="date"
              />
            )}
          </FormField>
          <FormField
            label="Time"
            hint="Optional. Leave empty for the whole day."
            error={errors.nextStepTime?.message}
          >
            {(fieldProps) => (
              <input {...fieldProps} {...timeField} type="time" />
            )}
          </FormField>
        </div>
      </form>
    </Dialog>
  );
}
