/** The contacts page state that lives in the URL: the search text and the selected contact. */
export interface ContactsSearchState {
  query: string;
  contactId: string | null;
}

/** Reads the search text (`q`, exactly as written) and the selected contact (`contact`). */
export function readContactsSearch(search: string): ContactsSearchState {
  const params = new URLSearchParams(search);
  return {
    query: params.get('q') ?? '',
    contactId: params.get('contact'),
  };
}

/**
 * Builds the query string of the contacts page. Blank text and no contact leave their parameters
 * out, so the URL has no `?` when nothing is set. Only these two parameters exist on the page.
 */
export function buildContactsSearch(state: ContactsSearchState): string {
  const params = new URLSearchParams();
  if (state.query !== '') {
    params.set('q', state.query);
  }
  if (state.contactId !== null) {
    params.set('contact', state.contactId);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/**
 * The live text for the result count, as the board search has it. Empty while the text is blank;
 * the count is the number of rows shown.
 */
export function describeContactResult(shown: number, query: string): string {
  if (query.trim() === '') return '';
  if (shown === 0) return 'No contacts match';
  return shown === 1 ? '1 contact shown' : `${shown} contacts shown`;
}
