import { startTransition, useEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useNavigation } from 'react-router';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  type Application,
  type ApplicationStatus,
  StageDot,
} from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { Button, ButtonLink, FormField, Select } from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';
import { applicationFormResolver } from '../model/application-form-resolver';
import {
  createDefaultValues,
  toCreateApplicationBody,
  toFormValues,
  toUpdateApplicationBody,
} from '../model/application-form-values';
import { describeSaveFailure } from '../model/application-save-errors';
import { useSaveApplication } from '../model/use-save-application';
import styles from './ApplicationForm.module.css';
import { NotesField } from './NotesField';
import { ValidationSummary } from './ValidationSummary';

type ScheduleField = 'nextStepDate' | 'nextStepTime';
const SCHEDULE_FIELDS: readonly ScheduleField[] = [
  'nextStepDate',
  'nextStepTime',
];

/** The form of a new application: it starts in the stage the form was opened for. */
interface CreateApplicationFormProps {
  mode: 'create';
  stage: ApplicationStatus;
  /** Where Cancel goes on desktop: the board, on the same stage. */
  exitTo: string;
}

/** The form of a saved application: its values, with no stage field (a move changes the stage). */
interface EditApplicationFormProps {
  mode: 'edit';
  application: Application;
  exitTo: string;
}

export type ApplicationFormProps =
  CreateApplicationFormProps | EditApplicationFormProps;

const STAGE_OPTIONS = APPLICATION_STATUSES.map((status) => ({
  value: status,
  label: APPLICATION_STATUS_LABELS[status],
  icon: <StageDot status={status} />,
}));

const SAVE_LABEL = { create: 'Add to board', edit: 'Save changes' } as const;

/**
 * The application form for create and edit. Create saves with `POST`, which always carries the
 * stage; edit saves with `PATCH`, which never does. The rules live in
 * `model/application-form.schema.ts`. A failed save puts the server's field errors on their fields
 * and shows any other failure as one alert (`model/application-save-errors.ts`).
 * A saved form replaces itself with the detail page of the application, and stays locked until then.
 */
export function ApplicationForm(props: ApplicationFormProps) {
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const save = useSaveApplication();
  // The saved application's id, once the save answers. The form leaves only when the router is idle:
  // if the user chose another page meanwhile, its chunk is loading and the navigation is pending.
  // The update is a transition, so the router's pending state commits with it. An urgent update
  // would render first, still see the idle router, and pull a user who just pressed Cancel away.
  const [savedId, setSavedId] = useState<string | null>(null);
  useEffect(() => {
    if (savedId !== null && navigation.state === 'idle') {
      // Replace, so Back does not return to the submitted form.
      navigate(`/applications/${savedId}`, { replace: true });
    }
  }, [savedId, navigation.state, navigate]);
  // Locked from the first save until the form leaves the page: the detail chunk can load slowly,
  // and a second submit then would create a duplicate.
  const locked = save.isPending || save.isSuccess;
  const form = useForm<ApplicationFormValues>({
    resolver: applicationFormResolver,
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues:
      props.mode === 'create'
        ? createDefaultValues(props.stage)
        : toFormValues(props.application),
  });

  const footerRef = useRef<HTMLDivElement>(null);
  const { errors, isSubmitted } = form.formState;

  // The date and the time are one schedule. A change re-checks both once the form was submitted,
  // because RHF re-checks only the changed field. A blur re-checks only the fields that have no
  // server error: a blur without an edit must not erase what the server said. Focus stays put.
  const recheckSchedule = (names: readonly ScheduleField[]) => {
    if (isSubmitted && names.length > 0) {
      void form.trigger([...names], { shouldFocus: false });
    }
  };
  const onScheduleChange = () => recheckSchedule(SCHEDULE_FIELDS);
  const onScheduleBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Focus moves to Cancel or the submit button in the footer: a click there must land. Both
    // checks run on submit anyway, and a re-check here would remove the summary and move the footer
    // before the release.
    if (footerRef.current?.contains(event.relatedTarget)) {
      return;
    }
    recheckSchedule(
      SCHEDULE_FIELDS.filter(
        (name) => form.getFieldState(name).error?.type !== 'server',
      ),
    );
  };

  // Derived in render: the count drops as fields are fixed, and the summary goes at zero.
  const invalidCount = Object.keys(errors).length;
  // The summary wins over a plain save alert. The mixed alert shows with the summary, because it
  // names problems the fields cannot show. Field-only failures have no alert, so fixing those
  // fields cannot bring one back.
  const saveFailure = save.isError
    ? describeSaveFailure(save.error, props.mode)
    : null;
  const saveAlert =
    saveFailure?.alert && (saveFailure.fields.length > 0 || invalidCount === 0)
      ? saveFailure.alert
      : undefined;

  const submit = form.handleSubmit(
    (values) => {
      const request =
        props.mode === 'create'
          ? { mode: 'create' as const, body: toCreateApplicationBody(values) }
          : {
              mode: 'edit' as const,
              id: props.application.id,
              body: toUpdateApplicationBody(values),
            };
      save.mutate(request, {
        onSuccess: (saved, sent) => {
          const id = sent.mode === 'edit' ? sent.id : saved.id;
          startTransition(() => setSavedId(id));
        },
        onError: (error) => {
          // Field errors go on their fields; the first one in form order gets the focus.
          const { fields } = describeSaveFailure(error, props.mode);
          for (const { field, message } of fields) {
            form.setError(field, { type: 'server', message });
          }
          const first = fields[0];
          if (first) {
            form.setFocus(first.field);
          }
        },
      });
    },
    // An invalid submit clears the last save error, so it does not come back once the fields are fixed.
    () => save.reset(),
  );

  // The field that stayed active when the window lost focus. Returning to the window fires focus on
  // it again, which is not a move: it is skipped once, and every focus clears the record.
  const activeAtWindowLoss = useRef<HTMLElement | null>(null);

  // The sticky bars cover the bottom (and on mobile the top) of the window. A browser does not
  // scroll a field that is already partly in the window, so a focused field can stay hidden under a
  // bar. This scrolls the focused control clear of them, using the scroll margins of the form's
  // controls. Skipped: the footer (a press there must not move the page before the release, the
  // lost-click bug), a focus caused by a mouse or touch press (the page must not move between press
  // and release), and targets outside the form (the Select menu is portalled, but React events bubble
  // through the portal).
  const onFormFocus = (event: FocusEvent<HTMLFormElement>) => {
    const target = event.target;
    const returnedToWindow = target === activeAtWindowLoss.current;
    activeAtWindowLoss.current = null;
    if (returnedToWindow) return;
    if (!(target instanceof HTMLElement)) return;
    if (footerRef.current?.contains(target)) return;
    if (!event.currentTarget.contains(target)) return;
    if (target.matches(':active')) return;
    target.scrollIntoView({ block: 'nearest' });
  };

  // During a move between fields the element is no longer active here; when the window loses focus
  // it stays active.
  const onFormBlur = (event: FocusEvent<HTMLFormElement>) => {
    const target = event.target;
    activeAtWindowLoss.current =
      target instanceof HTMLElement && document.activeElement === target
        ? target
        : null;
  };

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={submit}
      onFocus={onFormFocus}
      onBlur={onFormBlur}
    >
      {saveAlert ? (
        <p role="alert" className={styles.alert}>
          {saveAlert}
        </p>
      ) : null}
      {invalidCount > 0 ? <ValidationSummary count={invalidCount} /> : null}

      <div className={styles.row}>
        <FormField label="Company" required error={errors.company?.message}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('company')}
              required
              autoComplete="organization"
              placeholder="e.g. Lumo Health"
            />
          )}
        </FormField>
        <FormField label="Role" required error={errors.role?.message}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('role')}
              required
              autoComplete="off"
              placeholder="e.g. Software Engineer"
            />
          )}
        </FormField>
      </div>

      <div className={styles.row}>
        <FormField
          label="Vacancy link"
          hint="Paste the link from the job ad so you can reopen it later."
          error={errors.vacancyUrl?.message}
        >
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('vacancyUrl')}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://"
            />
          )}
        </FormField>
      </div>

      <div className={styles.row}>
        {props.mode === 'create' ? (
          <FormField label="Stage" error={errors.stage?.message}>
            {(fieldProps) => (
              <Controller
                control={form.control}
                name="stage"
                render={({ field }) => (
                  <Select
                    {...fieldProps}
                    ref={field.ref}
                    options={STAGE_OPTIONS}
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              />
            )}
          </FormField>
        ) : null}
        <FormField label="Next step" error={errors.nextStepLabel?.message}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('nextStepLabel')}
              autoComplete="off"
            />
          )}
        </FormField>
        <FormField label="Next step date" error={errors.nextStepDate?.message}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('nextStepDate', {
                onChange: onScheduleChange,
                onBlur: onScheduleBlur,
              })}
              type="date"
            />
          )}
        </FormField>
        <FormField
          label="Next step time"
          hint="Optional. Leave empty for the whole day."
          error={errors.nextStepTime?.message}
        >
          {(fieldProps) => (
            <input
              {...fieldProps}
              {...form.register('nextStepTime', {
                onChange: onScheduleChange,
                onBlur: onScheduleBlur,
              })}
              type="time"
            />
          )}
        </FormField>
      </div>

      <div className={styles.row}>
        <NotesField
          control={form.control}
          register={form.register}
          error={errors.notes?.message}
        />
      </div>

      <div className={styles.footer} ref={footerRef}>
        {isDesktop ? (
          <ButtonLink to={props.exitTo} variant="secondary">
            Cancel
          </ButtonLink>
        ) : null}
        <Button type="submit" loading={locked} className={styles.submit}>
          {SAVE_LABEL[props.mode]}
        </Button>
      </div>
    </form>
  );
}
