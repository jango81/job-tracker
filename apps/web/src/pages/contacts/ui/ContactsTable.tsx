import { useEffect, useRef, type RefObject } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  StageDot,
  type ContactListItem,
} from '@/entities/application';
import { getInitials } from '@/shared/lib';
import { LIST_ORIGIN_STATE } from '../model/contact-return';
import { buildContactsSearch } from '../model/contact-search';
import styles from './ContactsTable.module.css';

export interface ContactsTableProps {
  /** The contacts in display order (see `sortContacts`), already narrowed by the search. */
  contacts: readonly ContactListItem[];
  /** The id of the contact the detail panel shows; its name link is marked as the current one. */
  selectedId: string | undefined;
  /** The search text, kept in the link so a pick does not clear it. */
  query: string;
  /**
   * Holds the id of the row to focus when the table mounts: the row the user left for a narrow
   * detail. Leave it out otherwise.
   */
  restoreFocusRef?: RefObject<string | null>;
}

/**
 * The contacts as a table. The name is a link that selects the contact (`?contact=<id>`, with the
 * search text kept as `?q=`), so the selection works from the keyboard and is announced. A person
 * linked to two applications has two rows. On narrow screens the company column is hidden, so the
 * table never scrolls sideways; the company is shown in the detail panel.
 */
export function ContactsTable({
  contacts,
  selectedId,
  query,
  restoreFocusRef,
}: ContactsTableProps) {
  const nameLinks = useRef(new Map<string, HTMLAnchorElement>());

  // Runs when the table mounts: the list appears again after a narrow detail, and the row the user
  // left gets focus. The ref object is stable, so later renders (typing in the search) do not run it.
  useEffect(() => {
    const id = restoreFocusRef?.current;
    if (id) nameLinks.current.get(id)?.focus();
  }, [restoreFocusRef]);

  return (
    <div className={styles.wrap}>
      <table className={styles.table} aria-label="Contacts">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col" className={styles.companyColumn}>
              Company
            </th>
            <th scope="col">Application</th>
          </tr>
        </thead>
        <tbody>
          {contacts.map((contact) => {
            const selected = contact.id === selectedId;
            const { application } = contact;
            return (
              <tr key={contact.id} data-selected={selected || undefined}>
                <td>
                  <span className={styles.name}>
                    <span aria-hidden="true" className={styles.avatar}>
                      {getInitials(contact.name)}
                    </span>
                    <Link
                      ref={(node) => {
                        if (node) nameLinks.current.set(contact.id, node);
                        else nameLinks.current.delete(contact.id);
                      }}
                      to={{
                        search: buildContactsSearch({
                          query,
                          contactId: contact.id,
                        }),
                      }}
                      state={LIST_ORIGIN_STATE}
                      aria-current={selected ? 'true' : undefined}
                      className={styles.nameLink}
                    >
                      {contact.name}
                    </Link>
                  </span>
                </td>
                <td className={styles.companyColumn}>{application.company}</td>
                <td>
                  <span className={styles.application}>
                    <span className={styles.role}>{application.role}</span>
                    <span className={styles.stage}>
                      <StageDot status={application.status} />
                      {APPLICATION_STATUS_LABELS[application.status]}
                    </span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
