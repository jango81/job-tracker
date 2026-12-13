import type { BoardCard } from '../api/board.schema';

/**
 * Whether an application matches the search text. The text is trimmed and matched as a
 * case-insensitive substring of "company role". Blank text matches every application.
 */
export function matchesApplicationQuery(
  card: BoardCard,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  return `${card.company} ${card.role}`.toLowerCase().includes(needle);
}
