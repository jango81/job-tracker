import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import type { RecruiterContact } from '@/entities/application';
import { getSessionEpoch } from '@/shared/api';
import { Button, FormField } from '@/shared/ui';
import {
  EMPTY_CONTACT_VALUES,
  toCreateContactBody,
} from '../model/contact-form-values';
import {
  contactFormSchema,
  type ContactFormValues,
} from '../model/contact-form.schema';
import { describeContactSaveFailure } from '../model/contact-save-errors';
import { useSaveContact } from '../model/use-save-contact';
import styles from './ContactForm.module.css';

export interface ContactFormProps {
  applicationId: string;
  /**
   * Called with the saved contact. `restoreFocus` is true when the focus was in the form, or nowhere,
   * so the card can move it to the Add button when the form closes.
   */
  onSaved: (contact: RecruiterContact, restoreFocus: boolean) => void;
  /** Called by Cancel and Escape. Nothing is sent, and it does nothing while a save runs. */
  onCancel: () => void;
}

/**
 * The inline form for a new recruiter contact. It opens with the focus on the name and waits for the
 * server: while the save runs the form stays open and busy, Cancel and Escape do nothing, and the
 * typed values stay when the save fails. Server field errors go on their fields; the rest is one alert.
 */
export function ContactForm({
  applicationId,
  onSaved,
  onCancel,
}: ContactFormProps) {
  const headingId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // A submit sent before the form shows it is busy (a double Enter in one task) sends nothing. Cleared
  // when the save fails; a saved contact closes the form, so it stays set then.
  const sending = useRef(false);
  // The token session the form was opened in. A save that answers after it ended shows nothing.
  const [mountedIn] = useState(getSessionEpoch);
  const [formAlert, setFormAlert] = useState<string | undefined>(undefined);
  const save = useSaveContact();
  const saving = save.isPending;

  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: EMPTY_CONTACT_VALUES,
  });
  const { errors } = form.formState;

  useEffect(() => {
    form.setFocus('name');
  }, [form]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setFormAlert(undefined);
    void form.handleSubmit(
      (values) => {
        save.mutate(
          { applicationId, body: toCreateContactBody(values) },
          {
            onSuccess: (contact) => {
              if (mountedIn !== getSessionEpoch()) {
                sending.current = false;
                return;
              }
              const active = document.activeElement;
              const restoreFocus =
                active === null ||
                active === document.body ||
                (formRef.current?.contains(active) ?? false);
              onSaved(contact, restoreFocus);
            },
            onError: (error) => {
              sending.current = false;
              if (mountedIn !== getSessionEpoch()) return;
              const failure = describeContactSaveFailure(error);
              for (const { field, message } of failure.fields) {
                form.setError(field, { type: 'server', message });
              }
              const first = failure.fields[0];
              if (first) form.setFocus(first.field);
              setFormAlert(failure.alert);
            },
          },
        );
      },
      () => {
        sending.current = false;
      },
    )();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    // Escape during an IME composition only ends the composition.
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    // The synchronous guard: a submit of this task is busy before the render shows it.
    if (!sending.current) onCancel();
  }

  return (
    <form
      ref={formRef}
      className={styles.form}
      aria-labelledby={headingId}
      noValidate
      onSubmit={submit}
      onKeyDown={handleKeyDown}
    >
      <h3 id={headingId} className={styles.title}>
        New contact
      </h3>

      <FormField label="Name" required error={errors.name?.message}>
        {(fieldProps) => (
          <input
            {...fieldProps}
            {...form.register('name')}
            required
            autoComplete="off"
            placeholder="e.g. Elina Virta"
          />
        )}
      </FormField>

      <FormField label="Email" error={errors.email?.message}>
        {(fieldProps) => (
          <input
            {...fieldProps}
            {...form.register('email')}
            type="email"
            autoComplete="off"
            placeholder="name@company.com"
          />
        )}
      </FormField>

      <FormField label="Phone" error={errors.phone?.message}>
        {(fieldProps) => (
          <input
            {...fieldProps}
            {...form.register('phone')}
            type="tel"
            autoComplete="off"
            placeholder="+358 …"
          />
        )}
      </FormField>

      <FormField label="Profile link" error={errors.profileUrl?.message}>
        {(fieldProps) => (
          <input
            {...fieldProps}
            {...form.register('profileUrl')}
            type="url"
            autoComplete="off"
            placeholder="https://www.linkedin.com/in/…"
          />
        )}
      </FormField>

      <FormField label="Note" error={errors.note?.message}>
        {(fieldProps) => (
          <textarea
            {...fieldProps}
            {...form.register('note')}
            rows={3}
            autoComplete="off"
          />
        )}
      </FormField>

      {formAlert ? (
        <p role="alert" className={styles.alert}>
          {formAlert}
        </p>
      ) : null}

      <div className={styles.actions}>
        <Button
          variant="secondary"
          className={styles.button}
          aria-disabled={saving || undefined}
          onClick={() => {
            if (!sending.current) onCancel();
          }}
        >
          Cancel
        </Button>
        <Button type="submit" className={styles.button} loading={saving}>
          Add contact
        </Button>
      </div>
    </form>
  );
}
