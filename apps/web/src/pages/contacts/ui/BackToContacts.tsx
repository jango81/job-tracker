import { ChevronLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { cameFromList } from '../model/contact-return';
import { buildContactsSearch } from '../model/contact-search';
import styles from './BackToContacts.module.css';

export interface BackToContactsProps {
  /** The search text the list keeps. */
  query: string;
}

/**
 * The back control of the contact detail in one-pane mode (below 1249px). A detail picked from the
 * list pops its history entry, so the list is not pushed a second time. Any other detail (opened by
 * a link or from the mobile search) has no list entry before it, so its entry is replaced by the
 * list: the control never leaves the contacts page.
 */
export function BackToContacts({ query }: BackToContactsProps) {
  const location = useLocation();
  const navigate = useNavigate();

  function handleClick() {
    if (cameFromList(location.state)) {
      navigate(-1);
      return;
    }
    navigate(
      { search: buildContactsSearch({ query, contactId: null }) },
      { replace: true },
    );
  }

  return (
    <button type="button" className={styles.back} onClick={handleClick}>
      <ChevronLeft size={20} strokeWidth={2.2} aria-hidden="true" />
      Contacts
    </button>
  );
}
