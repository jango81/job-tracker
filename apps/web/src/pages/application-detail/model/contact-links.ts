/**
 * The `mailto:` link of a contact's email. The address is encoded, except its `@`, so a `?` or a
 * `&` in it cannot add a header or a parameter to the link.
 */
export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}`;
}

/**
 * The `tel:` link of a contact's phone number: its digits, with a leading `+` kept. Spaces,
 * brackets, dots and hyphens are dropped. Null when the text has no digit, so no empty link is shown.
 */
export function telHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits === '') return null;
  const plus = /^\s*\+/.test(phone) ? '+' : '';
  return `tel:${plus}${digits}`;
}
