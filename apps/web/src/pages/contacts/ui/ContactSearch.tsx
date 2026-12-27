import { Search } from 'lucide-react';
import { VisuallyHidden } from '@/shared/ui';
import styles from './ContactSearch.module.css';

export interface ContactSearchProps {
  /** The search text exactly as typed, spaces included. */
  query: string;
  onChange: (query: string) => void;
}

/** The search field of the contacts header. It matches the name, the company and the email. */
export function ContactSearch({ query, onChange }: ContactSearchProps) {
  return (
    <label className={styles.field} data-filled={query !== '' ? '' : undefined}>
      <Search size={16} strokeWidth={2} aria-hidden="true" />
      <VisuallyHidden>Search contacts</VisuallyHidden>
      <input
        type="search"
        className={styles.input}
        placeholder="Search name, company, email"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
