import { Controller, useForm } from 'react-hook-form';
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
import { useSaveApplication } from '../model/use-save-application';
import styles from './ApplicationForm.module.css';
import { ValidationSummary } from './ValidationSummary';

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
 * `model/application-form.schema.ts`; mapping server errors onto fields comes with the next steps.
 */
export function ApplicationForm(props: ApplicationFormProps) {
  const isDesktop = useIsDesktop();
  const save = useSaveApplication();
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

  const { errors, isSubmitted } = form.formState;

  // The date and the time are one schedule. A change or blur of either re-checks both once the
  // form was submitted, because RHF re-checks only the changed field. Focus stays where it is.
  const revalidateSchedule = () => {
    if (isSubmitted) {
      void form.trigger(['nextStepDate', 'nextStepTime'], {
        shouldFocus: false,
      });
    }
  };

  // Derived in render: the count drops as fields are fixed, and the summary goes at zero.
  const invalidCount = Object.keys(errors).length;

  const submit = form.handleSubmit(
    (values) => {
      save.mutate(
        props.mode === 'create'
          ? { mode: 'create', body: toCreateApplicationBody(values) }
          : {
              mode: 'edit',
              id: props.application.id,
              body: toUpdateApplicationBody(values),
            },
      );
    },
    // An invalid submit clears the last save error, so it does not come back once the fields are fixed.
    () => save.reset(),
  );

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      {invalidCount > 0 ? (
        <ValidationSummary count={invalidCount} />
      ) : save.isError ? (
        <p role="alert" className={styles.alert}>
          We could not save the application. Try again.
        </p>
      ) : null}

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
                onChange: revalidateSchedule,
                onBlur: revalidateSchedule,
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
                onChange: revalidateSchedule,
                onBlur: revalidateSchedule,
              })}
              type="time"
            />
          )}
        </FormField>
      </div>

      <div className={styles.row}>
        <FormField label="Notes" error={errors.notes?.message}>
          {(fieldProps) => (
            <textarea {...fieldProps} {...form.register('notes')} rows={4} />
          )}
        </FormField>
      </div>

      <div className={styles.footer}>
        {isDesktop ? (
          <ButtonLink to={props.exitTo} variant="secondary">
            Cancel
          </ButtonLink>
        ) : null}
        <Button
          type="submit"
          loading={save.isPending}
          className={styles.submit}
        >
          {SAVE_LABEL[props.mode]}
        </Button>
      </div>
    </form>
  );
}
