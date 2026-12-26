const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

/**
 * A user-supplied link as a URL, or null when it is not an absolute http or https link. Anything
 * else (javascript:, data:, mailto:, relative paths, garbage) must never become an href.
 * `new URL` lower-cases the scheme and ignores leading spaces, so `JAVASCRIPT:` and ` javascript:`
 * are rejected by the same protocol check. A link with a user name or a password (`https://user:pass@host`)
 * is rejected too, as the API rejects it (`IsWebLink` with `disallow_auth`), so no credentials are shown.
 */
export function parseWebLink(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!WEB_PROTOCOLS.has(url.protocol)) return null;
  if (url.username !== '' || url.password !== '') return null;
  return url;
}

/**
 * The text a reader sees for a link: the host, the path, the query and the hash, without the scheme.
 * `URL.host` is punycode for an internationalised host, so a lookalike name shows as its ASCII form.
 */
export function formatWebLinkText(url: URL): string {
  const path = url.pathname === '/' ? '' : url.pathname;
  return `${url.host}${path}${url.search}${url.hash}`;
}
