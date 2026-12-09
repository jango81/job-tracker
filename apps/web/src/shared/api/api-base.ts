/** The base path of the API. Only requests under it carry the bearer token or refresh on 401. */
export const API_BASE_URL = '/api/v1';

/** Matches absolute (`https://host/x`) and protocol-relative (`//host/x`, `/\host/x`) URLs. */
const ABSOLUTE_URL_PATTERN = /^([a-z][a-z\d+.-]*:)?[/\\]{2}/i;

/**
 * True when a request goes to our API: it uses the API base (or none, which means the default)
 * and its URL is not absolute. Anything else is a foreign request that must never get the token.
 */
export function isApiRequest(config: {
  baseURL?: string;
  url?: string;
}): boolean {
  const baseURL = config.baseURL ?? API_BASE_URL;
  const isAbsoluteUrl =
    config.url !== undefined && ABSOLUTE_URL_PATTERN.test(config.url);
  return baseURL === API_BASE_URL && !isAbsoluteUrl;
}
