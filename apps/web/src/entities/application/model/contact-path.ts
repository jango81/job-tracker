/**
 * The contacts page with one contact open: the link a search result takes. The page reads the id
 * back with `readContactsSearch`, so this is the only place that writes the parameter for a link.
 */
export function contactPath(contactId: string): string {
  return `/contacts?contact=${encodeURIComponent(contactId)}`;
}
