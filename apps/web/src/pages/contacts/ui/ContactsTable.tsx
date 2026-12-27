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
   * Holds the id of the row to focus when the table mounts: the row the user left for a one-pane
   * detail. Leave it out otherwise. The id is cleared once it is used.
   */
  restoreFocusRef?: RefObject<string | null>;
  /**
   * The location state a pick carries. Only the one-pane list sets it (`LIST_ORIGIN_STATE`),
   * because only there does the entry before a detail show the list.
   */
  pickState?: typeof LIST_ORIGIN_STATE;
  /**
   * Called when the remembered row is not in the table: the page then moves focus to its heading.
   */
  onRestoreMissed?: () => void;
}

/**
 * The contacts as a table. The name is a link that selects the contact (`?contact=<id>`, with the
 * search text kept as `?q=`), so the selection works from the keyboard and is announced. A person
 * linked to two applications has two rows. Below 768px the company column is hidden, so the
 * table never scrolls sideways; the company is shown in the detail panel.
 */
export function ContactsTable({
  contacts,
  selectedId,
  query,
  restoreFocusRef,
  pickState,
  onRestoreMissed,
}: ContactsTableProps) {
  const nameLinks = useRef(new Map<string, HTMLAnchorElement>());
  const mounted = useRef(false);

  // The list appears again after a one-pane detail: the row the user left gets focus, once. Only
  // the first run counts: a later change of the prop (a resize to one-pane) does not take focus
  // from the search field. The id is cleared after use, so a later mount (the rows coming back
  // after a no-match while the user types) does not focus that row either.
  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    const id = restoreFocusRef?.current;
    if (restoreFocusRef === undefined || !id) return;
    restoreFocusRef.current = null;
    const link = nameLinks.current.get(id);
    if (link) link.focus();
    else onRestoreMissed?.();
  }, [restoreFocusRef, onRestoreMissed]);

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
                      state={pickState}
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
