import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  StageDot,
  type ContactListItem,
} from '@/entities/application';
import {
  formatWebLinkText,
  getInitials,
  mailtoHref,
  parseWebLink,
  telHref,
} from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import styles from './ContactDetail.module.css';

export interface ContactDetailProps {
  contact: ContactListItem;
  /** Moves focus to the name when the panel mounts: the one-pane detail screen does this. */
  focusHeading?: boolean;
}

/**
 * The detail panel of one contact: its name, the saved email, phone and profile, the application it
 * is linked to, and its note. Empty fields are left out. The email and the phone are links; the
 * profile is a link only when it is an http or https link, and any other saved value is plain text.
 */
export function ContactDetail({ contact, focusHeading }: ContactDetailProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { name, email, phone, profileUrl, note, application } = contact;
  const profile = profileUrl ? parseWebLink(profileUrl) : null;
  const phoneLink = phone ? telHref(phone) : null;

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  return (
    <aside aria-labelledby={headingId} className={styles.panel}>
      <div className={styles.header}>
        <span aria-hidden="true" className={styles.avatar}>
          {getInitials(name)}
        </span>
        <h2
          ref={headingRef}
          tabIndex={-1}
          id={headingId}
          className={styles.name}
        >
          {name}
        </h2>
      </div>

      <dl className={styles.fields}>
        {email ? (
          <Field label="Email">
            <a className={styles.link} href={mailtoHref(email)}>
              {email}
            </a>
          </Field>
        ) : null}
        {phone ? (
          <Field label="Phone">
            {phoneLink === null ? (
              phone
            ) : (
              <a className={styles.link} href={phoneLink}>
                {phone}
              </a>
            )}
          </Field>
        ) : null}
        {profileUrl ? (
          <Field label="Profile">
            {profile === null ? (
              profileUrl
            ) : (
              <a
                className={styles.link}
                href={profile.href}
                target="_blank"
                rel="noopener noreferrer"
                title={profile.href}
              >
                {formatWebLinkText(profile)}{' '}
                <VisuallyHidden>(opens in a new tab)</VisuallyHidden>
              </a>
            )}
          </Field>
        ) : null}
        <Field label="Application">
          <Link
            className={styles.link}
            to={`/applications/${encodeURIComponent(application.id)}`}
          >
            {application.company}, {application.role}
          </Link>
          <span className={styles.stage}>
            <StageDot status={application.status} />
            {APPLICATION_STATUS_LABELS[application.status]}
          </span>
        </Field>
      </dl>

      {note ? (
        <div className={styles.noteBlock}>
          <h3 className={styles.noteTitle}>Note</h3>
          <p className={styles.note}>{note}</p>
        </div>
      ) : null}
    </aside>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}
