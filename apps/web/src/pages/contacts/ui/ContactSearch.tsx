import { Search } from 'lucide-react';
import type { Ref } from 'react';
import { VisuallyHidden } from '@/shared/ui';
import styles from './ContactSearch.module.css';

export interface ContactSearchProps {
  /** The search text exactly as typed, spaces included. */
  query: string;
  onChange: (query: string) => void;
  /** Lets the page move focus to the field, for example after Clear search. */
  inputRef?: Ref<HTMLInputElement>;
}

/** The search field of the contacts header. It matches the name, the company and the email. */
export function ContactSearch({
  query,
  onChange,
  inputRef,
}: ContactSearchProps) {
  return (
    <label className={styles.field} data-filled={query !== '' ? '' : undefined}>
      <Search size={16} strokeWidth={2} aria-hidden="true" />
      <VisuallyHidden>Search contacts</VisuallyHidden>
      <input
        ref={inputRef}
        type="search"
        className={styles.input}
        placeholder="Search name, company, email"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
