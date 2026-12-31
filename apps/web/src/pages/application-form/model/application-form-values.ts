import {
  type Application,
  type ApplicationFields,
  type ApplicationStatus,
  type CreateApplicationBody,
  type UpdateApplicationBody,
} from '@/entities/application';
import { fromDateTimeInputs, toDateTimeInputs } from '@/shared/lib';
import type { ApplicationFormValues } from './application-form.schema';

/** The values of a new application: every field empty, and the stage the form was opened for. */
export function createDefaultValues(
  stage: ApplicationStatus,
): ApplicationFormValues {
  return {
    company: '',
    role: '',
    vacancyUrl: '',
    stage,
    nextStepLabel: '',
    nextStepDate: '',
    nextStepTime: '',
    notes: '',
    logoKey: null,
  };
}

/** The form values of a saved application, in the local time zone. */
export function toFormValues(application: Application): ApplicationFormValues {
  const nextStep = application.nextStepAt
    ? toDateTimeInputs(new Date(application.nextStepAt))
    : { date: '', time: '' };

  return {
    company: application.company,
    role: application.role,
    vacancyUrl: application.vacancyUrl ?? '',
    stage: application.status,
    nextStepLabel: application.nextStepLabel ?? '',
    nextStepDate: nextStep.date,
    nextStepTime: nextStep.time,
    notes: application.notes ?? '',
    logoKey: application.logoKey,
  };
}

/** Empty or whitespace-only text is `null`; other text is trimmed. */
function trimOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * The fields both bodies share. Notes are sent as typed (the API keeps them as sent); an empty
 * date means no next step, and a time without a date is not sent either.
 */
function toApplicationFields(values: ApplicationFormValues): ApplicationFields {
  const nextStepAt = fromDateTimeInputs(
    values.nextStepDate,
    values.nextStepTime,
  );

  return {
    company: values.company.trim(),
    role: values.role.trim(),
    vacancyUrl: trimOrNull(values.vacancyUrl),
    nextStepAt: nextStepAt ? nextStepAt.toISOString() : null,
    nextStepLabel: trimOrNull(values.nextStepLabel),
    notes: values.notes.trim() === '' ? null : values.notes,
  };
}

/** The `POST` body. It always has the stage, because the API would default to `wishlist`. */
export function toCreateApplicationBody(
  values: ApplicationFormValues,
): CreateApplicationBody {
  return {
    ...toApplicationFields(values),
    status: values.stage,
    ...(values.logoKey !== null && { logoKey: values.logoKey }),
  };
}

/**
 * The `PATCH` body. It has no stage: the stage changes only through a move. `openedLogoKey` is the
 * logo the form was opened with: `logoKey: null` is sent only when the user removed that one, so a
 * logo that arrived after the form opened is left as it is.
 */
export function toUpdateApplicationBody(
  values: ApplicationFormValues,
  openedLogoKey: string | null,
): UpdateApplicationBody {
  const removed = openedLogoKey !== null && values.logoKey === null;
  return {
    ...toApplicationFields(values),
    ...(removed && { logoKey: null }),
  };
}
