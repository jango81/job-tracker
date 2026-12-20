import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  StageDot,
} from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { Button, ButtonLink, FormField, Select } from '@/shared/ui';
import {
  applicationFormSchema,
  type ApplicationFormValues,
} from '../model/application-form.schema';
import {
  createDefaultValues,
  toCreateApplicationBody,
} from '../model/application-form-values';
import { useSaveApplication } from '../model/use-save-application';
import styles from './ApplicationForm.module.css';

export interface ApplicationFormProps {
  /** The stage a new application starts in: the stage the form was opened for. */
  stage: ApplicationStatus;
  /** Where Cancel goes on desktop: the board, on the same stage. */
  exitTo: string;
}

const STAGE_OPTIONS = APPLICATION_STATUSES.map((status) => ({
  value: status,
  label: APPLICATION_STATUS_LABELS[status],
  icon: <StageDot status={status} />,
}));

/**
 * The form of a new application. It saves with `POST`, which always carries the stage. Rules and
 * the server error mapping come with the next steps; the form only sends what it holds.
 */
export function ApplicationForm({ stage, exitTo }: ApplicationFormProps) {
  const isDesktop = useIsDesktop();
  const save = useSaveApplication();
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: createDefaultValues(stage),
  });

  const submit = form.handleSubmit((values) => {
    save.mutate({ mode: 'create', body: toCreateApplicationBody(values) });
  });

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      {save.isError ? (
        <p role="alert" className={styles.alert}>
          We could not save the application. Try again.
        </p>
      ) : null}

      <div className={styles.row}>
        <FormField label="Company" required>
          {(props) => (
            <input
              {...props}
              {...form.register('company')}
              required
              autoComplete="organization"
              placeholder="e.g. Lumo Health"
            />
          )}
        </FormField>
        <FormField label="Role" required>
          {(props) => (
            <input
              {...props}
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
        >
          {(props) => (
            <input
              {...props}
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
        <FormField label="Stage">
          {(props) => (
            <Controller
              control={form.control}
              name="stage"
              render={({ field }) => (
                <Select
                  {...props}
                  options={STAGE_OPTIONS}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
          )}
        </FormField>
        <FormField label="Next step">
          {(props) => (
            <input
              {...props}
              {...form.register('nextStepLabel')}
              autoComplete="off"
            />
          )}
        </FormField>
        <FormField label="Next step date">
          {(props) => (
            <input {...props} {...form.register('nextStepDate')} type="date" />
          )}
        </FormField>
        <FormField
          label="Next step time"
          hint="Optional. Leave empty for the whole day."
        >
          {(props) => (
            <input {...props} {...form.register('nextStepTime')} type="time" />
          )}
        </FormField>
      </div>

      <div className={styles.row}>
        <FormField label="Notes">
          {(props) => (
            <textarea {...props} {...form.register('notes')} rows={4} />
          )}
        </FormField>
      </div>

      <div className={styles.footer}>
        {isDesktop ? (
          <ButtonLink to={exitTo} variant="secondary">
            Cancel
          </ButtonLink>
        ) : null}
        <Button
          type="submit"
          loading={save.isPending}
          className={styles.submit}
        >
          Add to board
        </Button>
      </div>
    </form>
  );
}
