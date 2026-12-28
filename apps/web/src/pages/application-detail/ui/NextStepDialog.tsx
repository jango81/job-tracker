import { useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { CalendarClock, Info } from 'lucide-react';
import { Button, Dialog, FormField } from '@/shared/ui';
import {
  formatNextStepDateLine,
  formatNextStepShortLine,
  readNativeInputValue,
  toDateTimeInputs,
} from '@/shared/lib';
import {
  addNextStepResolver,
  rescheduleResolver,
} from '../model/next-step-form.resolver';
import type { NextStepFormValues } from '../model/next-step-form.schema';
import { quickPicks, type QuickPick } from '../model/quick-picks';
import { chosenNextStepAt } from '../model/next-step-summary';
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

/** The lead of the summary line under the fields: what the chosen date and time will become. */
const SUMMARY_LEADS: Record<NextStepDialogMode, string> = {
  add: 'Next step',
  'set-date': 'Next step',
  reschedule: 'New time',
};

const FORM_ID = 'next-step-form';

const NONEXISTENT_TIME_MESSAGE =
  'That time does not exist on this date, because the clocks change. Choose another time.';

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
  const chosenTime = useWatch({ control: form.control, name: 'nextStepTime' });
  // A time that is half typed (the native input reports badInput) has no value to show. It is set by
  // the time field's change event, because the input's own value stays empty while it is half typed.
  const [timeIncomplete, setTimeIncomplete] = useState(false);
  // The summary follows the inputs as they are typed. It is not a live region: announcing every keystroke
  // would be noisy, and the saved value is announced when the dialog saves.
  const chosenAt = timeIncomplete
    ? null
    : chosenNextStepAt(chosenDate, chosenTime);
  const subtitle = current.nextStepLabel
    ? `${current.nextStepLabel} · ${company}`
    : company;

  // A synchronous guard: a second submit before the dialog closes (Enter twice, a double click in one
  // task) sends nothing. The dialog is mounted per opening, so the guard is fresh each time.
  const sent = useRef(false);
  const labelRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  function submit(values: NextStepFormValues) {
    if (sent.current) return;
    // The schema has passed, so a null here is a local time that does not exist on the date (the clocks
    // skip it). The field says so, and the next Save is not blocked: nothing was sent.
    const at = chosenNextStepAt(values.nextStepDate, values.nextStepTime);
    if (at === null) {
      form.setError('nextStepTime', {
        type: 'custom',
        message: NONEXISTENT_TIME_MESSAGE,
      });
      form.setFocus('nextStepTime');
      return;
    }
    sent.current = true;
    // In Add, a blank label keeps a label that is there now: a failed save may have brought it back
    // behind the dialog. With no label on the card, a blank label is sent as null.
    const keepsLabel =
      mode === 'add' &&
      values.nextStepLabel === '' &&
      current.nextStepLabel !== null;
    const label = values.nextStepLabel === '' ? null : values.nextStepLabel;
    // Compared as the form shows them, so stored seconds or the second of a repeated hour are not a change.
    const currentInputs =
      current.nextStepAt === null
        ? null
        : toDateTimeInputs(new Date(current.nextStepAt));
    const sameDate =
      currentInputs !== null &&
      currentInputs.date === values.nextStepDate &&
      currentInputs.time === values.nextStepTime;
    const sameLabel =
      mode !== 'add' || keepsLabel || label === (current.nextStepLabel || null);
    onClose();
    if (sameDate && sameLabel) return;
    const nextStepAt = at.toISOString();
    if (mode === 'add') {
      onSave(
        keepsLabel ? { nextStepAt } : { nextStepAt, nextStepLabel: label },
        'Next step added.',
      );
    } else {
      onSave(
        { nextStepAt },
        `Next step moved to ${formatNextStepDateLine(at, now)}.`,
      );
    }
  }

  /**
   * The skipped-time message depends on the date, so a new date makes it stale: it is cleared, and the
   * next Save checks again. The schema's messages are left alone; the schema still knows if the time is valid.
   */
  function clearStaleSkippedTime() {
    if (
      form.getFieldState('nextStepTime').error?.message ===
      NONEXISTENT_TIME_MESSAGE
    ) {
      form.clearErrors('nextStepTime');
    }
  }

  function choose(pick: QuickPick) {
    // A pick changes only the date, keeps the typed time and clears a date error.
    form.setValue('nextStepDate', pick.date, { shouldDirty: true });
    form.clearErrors('nextStepDate');
    clearStaleSkippedTime();
  }

  const dateField = form.register('nextStepDate', {
    onChange: clearStaleSkippedTime,
  });
  const timeField = form.register('nextStepTime', {
    onChange: (event: { target: EventTarget }) => {
      setTimeIncomplete(readNativeInputValue('', event.target) !== '');
    },
  });
  const labelField = form.register('nextStepLabel');

  return (
    <Dialog
      title={TITLES[mode]}
      description={subtitle}
      icon={<CalendarClock size={20} aria-hidden="true" />}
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
              {formatNextStepShortLine(currentDate, now)}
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
          {/* The date is required for assistive tech and validation; the form has noValidate, so the
              browser does not block the submit, and the asterisk of the design is not drawn. */}
          <FormField label="Date" error={errors.nextStepDate?.message}>
            {(fieldProps) => (
              <input
                {...fieldProps}
                {...dateField}
                ref={(element) => {
                  dateRef.current = element;
                  dateField.ref(element);
                }}
                type="date"
                required
              />
            )}
          </FormField>
          <FormField
            label={
              <>
                Time <span className={styles.optional}>(optional)</span>
              </>
            }
            error={errors.nextStepTime?.message}
          >
            {(fieldProps) => (
              <input {...fieldProps} {...timeField} type="time" />
            )}
          </FormField>
        </div>

        {chosenAt !== null ? (
          <div className={styles.summary}>
            <Info size={16} aria-hidden="true" className={styles.summaryIcon} />
            <span>
              {SUMMARY_LEADS[mode]}:{' '}
              <strong>{formatNextStepShortLine(chosenAt, now)}</strong>.
            </span>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
