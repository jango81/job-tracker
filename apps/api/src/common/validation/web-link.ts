/**
 * Schemes a user-supplied web link may use. Every table that stores such a link backs
 * this with a `CHECK (... ~* '^https?://')` constraint, for example
 * `CHK_applications_vacancy_url_http`.
 */
export const WEB_LINK_PROTOCOLS = ['http', 'https'] as const;
