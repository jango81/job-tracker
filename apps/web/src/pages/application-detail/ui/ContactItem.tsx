import type { Ref } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { RecruiterContact } from '@/entities/application';
import { formatWebLinkText, getInitials, parseWebLink } from '@/shared/lib';
import { Button, VisuallyHidden } from '@/shared/ui';
import { mailtoHref, telHref } from '../model/contact-links';
import styles from './ContactItem.module.css';

export interface ContactItemProps {
  contact: RecruiterContact;
  /**
   * Opens the edit form of this contact. It is absent while another form is open, so the row shows no
   * action then.
   */
  onEdit?: () => void;
  /** Receives the edit button, so the card can move the focus back to it when the form closes. */
  editRef?: Ref<HTMLButtonElement>;
  /** Opens the delete confirmation of this contact. Absent while a form is open. */
  onDelete?: () => void;
  /** Receives the delete button, so the card can return the focus to it when the dialog closes. */
  deleteRef?: Ref<HTMLButtonElement>;
}

/**
 * One recruiter contact: initials, name, then the fields that are saved, and its Edit and Delete buttons.
 * The email and the phone are links (`mailto:` and `tel:`); the profile link is shown only when it is an http or
 * https link, and any other saved value is shown as plain text. The note is plain text, with its line
 * breaks kept. Empty fields are left out.
 */
export function ContactItem({
  contact,
  onEdit,
  editRef,
  onDelete,
  deleteRef,
}: ContactItemProps) {
  const { name, email, phone, profileUrl, note } = contact;
  const profile = profileUrl === null ? null : parseWebLink(profileUrl);
  const phoneLink = phone === null ? null : telHref(phone);

  return (
    <li className={styles.item}>
      <span aria-hidden="true" className={styles.avatar}>
        {getInitials(name)}
      </span>
      <div className={styles.body}>
        <p className={styles.name}>{name}</p>
        {email !== null && email !== '' ? (
          <a className={styles.link} href={mailtoHref(email)}>
            {email}
          </a>
        ) : null}
        {phone !== null && phone !== '' ? (
          phoneLink === null ? (
            <span className={styles.text}>{phone}</span>
          ) : (
            <a className={styles.link} href={phoneLink}>
              {phone}
            </a>
          )
        ) : null}
        {profileUrl !== null && profileUrl !== '' ? (
          profile === null ? (
            <span className={styles.text}>{profileUrl}</span>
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
          )
        ) : null}
        {note !== null && note !== '' ? (
          <p className={styles.note}>{note}</p>
        ) : null}
      </div>
      {onEdit || onDelete ? (
        <div className={styles.actions}>
          {onEdit ? (
            <Button
              ref={editRef}
              variant="ghost"
              className={styles.action}
              aria-label={`Edit ${name}`}
              onClick={onEdit}
            >
              <Pencil size={16} aria-hidden="true" />
            </Button>
          ) : null}
          {onDelete ? (
            <Button
              ref={deleteRef}
              variant="ghost"
              className={styles.action}
              aria-label={`Delete ${name}`}
              onClick={onDelete}
            >
              <Trash2 size={16} aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
