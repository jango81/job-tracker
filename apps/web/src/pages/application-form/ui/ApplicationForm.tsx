import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { FocusEvent } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useNavigate, useNavigation } from 'react-router';
import {
  type Application,
  type ApplicationStatus,
  STAGE_OPTIONS,
} from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import {
  Button,
  ButtonLink,
  FormField,
  Select,
  VisuallyHidden,
} from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';
import { applicationFormResolver } from '../model/application-form-resolver';
import {
  createDefaultValues,
  toCreateApplicationBody,
  toFormValues,
  toUpdateApplicationBody,
} from '../model/application-form-values';
import { companyMatches } from '../model/company-match';
import { describeSaveFailure } from '../model/application-save-errors';
import { useSaveApplication } from '../model/use-save-application';
import { useVacancyAutofill } from '../model/use-vacancy-autofill';
import styles from './ApplicationForm.module.css';
import { autofillFieldProps } from './autofill-field-props';
import { CompanyLogoPreview } from './CompanyLogoPreview';
import { NotesField } from './NotesField';
import { RoleTextarea } from './RoleTextarea';
import { VacancyLinkField } from './VacancyLinkField';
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

const SAVE_LABEL = { create: 'Add to board', edit: 'Save changes' } as const;

/**
 * The application form for create and edit. Create saves with `POST`, which always carries the
 * stage; edit saves with `PATCH`, which never does. The rules live in
 * `model/application-form.schema.ts`. A failed save puts the server's field errors on their fields
 * and shows any other failure as one alert (`model/application-save-errors.ts`).
 * The create form can fill itself from the vacancy link (`model/use-vacancy-autofill.ts`); with
 * that on, the link field comes first.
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

  const autofill = useVacancyAutofill({
    form,
    enabled: props.mode === 'create',
  });

  // A logo applies only while the Company field names its company: a draft logo is the one the API
  // matched to the page's company, and a saved logo is the one of the saved company. The save then
  // keeps or clears it by the same rule, so no field for it is needed.
  const companyNow = useWatch({ control: form.control, name: 'company' });
  const [savedLogoRemoved, setSavedLogoRemoved] = useState(false);
  const draftLogo =
    props.mode === 'create' &&
    autofill.logo !== null &&
    companyMatches(companyNow, autofill.logo.company)
      ? autofill.logo
      : null;
  const savedLogoUrl =
    props.mode === 'edit' &&
    props.application.logoUrl !== null &&
    !savedLogoRemoved &&
    companyMatches(companyNow, props.application.company)
      ? props.application.logoUrl
      : null;
  const logoUrl = draftLogo?.dataUrl ?? savedLogoUrl;
  // The button goes with the tile, so the focus moves to the field the logo belonged to.
  const removeLogo = () => {
    if (props.mode === 'create') {
      autofill.removeLogo();
    } else {
      setSavedLogoRemoved(true);
    }
    form.setFocus('company');
  };

  // The availability can arrive while the user is in the link or role field. Both are then mounted
  // anew, which drops the focus, so it is put back.
  const focusedName = useRef('');
  const wasOn = useRef(autofill.on);
  useLayoutEffect(() => {
    if (wasOn.current === autofill.on) return;
    wasOn.current = autofill.on;
    const name = focusedName.current;
    if (
      document.activeElement === document.body &&
      (name === 'role' || name === 'vacancyUrl')
    ) {
      form.setFocus(name);
    }
  }, [autofill.on, form]);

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
          ? {
              mode: 'create' as const,
              body: toCreateApplicationBody(values, draftLogo?.draftId ?? null),
            }
          : {
              mode: 'edit' as const,
              id: props.application.id,
              body: toUpdateApplicationBody(
                values,
                props.application.logoUrl !== null && savedLogoRemoved,
              ),
            };
      // A late answer must not change a form that is being saved.
      autofill.cancel();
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
    focusedName.current = target.getAttribute('name') ?? '';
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
    // The focus left the field, so it is not put back there when autofill turns on.
    if (activeAtWindowLoss.current === null) focusedName.current = '';
  };

  // With autofill off the form keeps its own placeholders.
  const placeholders = !autofill.on
    ? {
        company: 'e.g. Lumo Health',
        role: 'e.g. Software Engineer',
        notes: undefined,
      }
    : autofill.loading
      ? {
          company: 'Looking for the company…',
          role: 'Looking for the role…',
          notes: 'A short summary will appear here…',
        }
      : {
          company: 'e.g. Northwind Oy',
          role: 'e.g. AI Developer',
          notes: 'Stack, work format, location, salary, deadline',
        };
  const linkRow = (
    <div className={styles.row}>
      <VacancyLinkField
        control={form.control}
        register={form.register}
        error={errors.vacancyUrl?.message}
        autofill={autofill}
        locked={locked}
        footerRef={footerRef}
      />
    </div>
  );

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={submit}
      onFocus={onFormFocus}
      onBlur={onFormBlur}
    >
      {autofill.on ? (
        <VisuallyHidden role="status" aria-live="polite">
          {autofill.announcement}
        </VisuallyHidden>
      ) : null}
      {saveAlert ? (
        <p role="alert" className={styles.alert}>
          {saveAlert}
        </p>
      ) : null}
      {invalidCount > 0 ? <ValidationSummary count={invalidCount} /> : null}

      {autofill.on ? linkRow : null}

      <div className={styles.row}>
        <div className={styles.companyField}>
          <FormField
            label="Company"
            required
            error={errors.company?.message}
            {...autofillFieldProps(autofill, 'company')}
          >
            {(fieldProps) => (
              <input
                {...fieldProps}
                {...form.register('company', {
                  onChange: () => autofill.onFieldEdit('company'),
                })}
                required
                autoComplete="organization"
                placeholder={placeholders.company}
                data-tinted={autofill.marks.company.tagged || undefined}
              />
            )}
          </FormField>
          {logoUrl !== null ? (
            <CompanyLogoPreview
              company={companyNow}
              logoUrl={logoUrl}
              onRemove={removeLogo}
            />
          ) : null}
        </div>
        <FormField
          label="Role"
          required
          error={errors.role?.message}
          {...autofillFieldProps(autofill, 'role')}
        >
          {(fieldProps) => {
            const registration = form.register('role', {
              onChange: () => autofill.onFieldEdit('role'),
            });
            const roleProps = {
              ...fieldProps,
              required: true,
              autoComplete: 'off',
              placeholder: placeholders.role,
              'data-tinted': autofill.marks.role.tagged || undefined,
            };
            return autofill.on ? (
              <RoleTextarea
                {...roleProps}
                control={form.control}
                registration={registration}
              />
            ) : (
              <input {...roleProps} {...registration} />
            );
          }}
        </FormField>
      </div>

      {autofill.on ? null : linkRow}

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
          autofill={autofillFieldProps(autofill, 'notes')}
          tinted={autofill.marks.notes.tagged === true}
          placeholder={placeholders.notes}
          onEdit={() => autofill.onFieldEdit('notes')}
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
