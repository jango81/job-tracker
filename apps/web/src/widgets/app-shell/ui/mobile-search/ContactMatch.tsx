import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import {
  contactSearchFields,
  type ContactListItem,
} from '@/entities/application';
import { getInitials } from '@/shared/lib';
import { highlightFields } from '../../model/mobile-search/highlight-match';
import { HighlightedText } from './HighlightedText';
import styles from './ContactMatch.module.css';

export interface ContactMatchProps {
  contact: ContactListItem;
  /** The trimmed search text, which is marked in the name and the company. */
  query: string;
}

/** One contact result: a link to the contact on the contacts page, with the matches marked. */
export function ContactMatch({ contact, query }: ContactMatchProps) {
  // The fields are name, company and email; the email is searched but not drawn.
  const [nameSegments = [], companySegments = []] = highlightFields(
    contactSearchFields(contact),
    query,
  );

  return (
    <Link
      to={`/contacts?contact=${encodeURIComponent(contact.id)}`}
      className={styles.link}
    >
      <span className={styles.avatar} aria-hidden="true">
        {getInitials(contact.name)}
      </span>
      <span className={styles.text}>
        <span className={styles.name}>
          <HighlightedText segments={nameSegments} />
        </span>
        <span className={styles.company}>
          <HighlightedText segments={companySegments} />
        </span>
      </span>
      <ChevronRight
        className={styles.chevron}
        size={18}
        strokeWidth={2.2}
        aria-hidden="true"
      />
    </Link>
  );
}
