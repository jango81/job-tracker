import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import type { RecruiterContact } from '@/entities/application';
import { getSessionEpoch } from '@/shared/api';
import { Button, FormField } from '@/shared/ui';
import {
  contactToFormValues,
  EMPTY_CONTACT_VALUES,
  toCreateContactBody,
  toUpdateContactBody,
} from '../model/contact-form-values';
import {
  contactFormSchema,
  type ContactFormValues,
} from '../model/contact-form.schema';
import { describeContactSaveFailure } from '../model/contact-save-errors';
import { useSaveContact, type ContactWrite } from '../model/use-save-contact';
import styles from './ContactForm.module.css';

/** What the form is for: a new contact, or the changes to a saved one. */
export type ContactFormTarget =
  { kind: 'add' } | { kind: 'edit'; contact: RecruiterContact };

/** A saved contact, with the kind of the form that saved it. */
export interface SavedContact {
  kind: 'add' | 'edit';
  contact: RecruiterContact;
}

export interface ContactFormProps {
  applicationId: string;
  /**
   * The form's target. It is read once, when the form opens: a reload of the application changes neither
   * the draft nor the contact the changes are compared with.
   */
  target: ContactFormTarget;
  /**
   * Called with the saved contact. `restoreFocus` is true when the focus was in the form, or nowhere,
   * so the card can move it back when the form closes.
   */
  onSaved: (saved: SavedContact, restoreFocus: boolean) => void;
  /**
   * Called by Cancel, Escape and by an edit that changes nothing, which sends nothing. `restoreFocus`
   * is true when the focus should go back to where the form was opened from.
   */
  onClose: (restoreFocus: boolean) => void;
}

/**
 * The inline form for a recruiter contact: adding one, or editing one. It opens with the focus on the
 * name and waits for the server: while the save runs the form stays open and busy, Cancel and Escape do
 * nothing, and the typed values stay when the save fails. Server field errors go on their fields; the
 * rest is one alert. An edit sends only the fields that changed.
 */
export function ContactForm({
  applicationId,
  target,
  onSaved,
  onClose,
}: ContactFormProps) {
  // The target when the form opened; the card keeps it, so a reload does not reach the form.
  const [start] = useState(target);
  const headingId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // A submit sent before the form shows it is busy (a double Enter in one task) sends nothing. Cleared
  // when the save fails or nothing changed; a saved contact closes the form, so it stays set then.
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
    defaultValues:
      start.kind === 'add'
        ? EMPTY_CONTACT_VALUES
        : contactToFormValues(start.contact),
  });
  const { errors } = form.formState;
  const isAdd = start.kind === 'add';

  useEffect(() => {
    form.setFocus('name');
  }, [form]);

  function send(write: ContactWrite) {
    save.mutate(write, {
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
        onSaved({ kind: start.kind, contact }, restoreFocus);
      },
      onError: (error) => {
        sending.current = false;
        if (mountedIn !== getSessionEpoch()) return;
        const failure = describeContactSaveFailure(error, start.kind);
        for (const { field, message } of failure.fields) {
          form.setError(field, { type: 'server', message });
        }
        const first = failure.fields[0];
        if (first) form.setFocus(first.field);
        setFormAlert(failure.alert);
      },
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setFormAlert(undefined);
    void form.handleSubmit(
      (values) => {
        if (start.kind === 'add') {
          send({
            kind: 'add',
            applicationId,
            body: toCreateContactBody(values),
          });
          return;
        }
        const body = toUpdateContactBody(values, start.contact);
        if (Object.keys(body).length === 0) {
          // Nothing changed: no request and no announcement, the form just closes.
          sending.current = false;
          onClose(true);
          return;
        }
        send({
          kind: 'edit',
          applicationId,
          contactId: start.contact.id,
          body,
        });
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
    if (!sending.current) onClose(true);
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
        {isAdd ? 'New contact' : 'Edit contact'}
      </h3>

      <FormField label="Name" required error={errors.name?.message}>
        {(fieldProps) => (
          <input
            {...fieldProps}
            {...form.register('name')}
            readOnly={saving}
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
            readOnly={saving}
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
            readOnly={saving}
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
            readOnly={saving}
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
            readOnly={saving}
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
            if (!sending.current) onClose(true);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" className={styles.button} loading={saving}>
          {isAdd ? 'Add contact' : 'Save contact'}
        </Button>
      </div>
    </form>
  );
}
