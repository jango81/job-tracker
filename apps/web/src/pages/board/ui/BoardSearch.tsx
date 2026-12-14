import { Search } from 'lucide-react';
import { VisuallyHidden } from '@/shared/ui';
import styles from './BoardSearch.module.css';

export interface BoardSearchProps {
  /** The search text exactly as typed, spaces included. */
  query: string;
  onChange: (query: string) => void;
}

/** The search field of the board header. It matches the company and the role. */
export function BoardSearch({ query, onChange }: BoardSearchProps) {
  return (
    <label className={styles.field} data-filled={query !== '' ? '' : undefined}>
      <Search size={16} strokeWidth={2} aria-hidden="true" />
      <VisuallyHidden>Search applications</VisuallyHidden>
      <input
        type="search"
        className={styles.input}
        placeholder="Search company or role"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
