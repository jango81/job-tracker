import { SINGLE_LINE_TEXT_PATTERN } from '../config/text-patterns';
import { HIDDEN_CHARACTERS_MESSAGE } from './hidden-characters';

/**
 * The first rule a non-empty web link breaks, in the order the user can fix them. The link
 * rules mirror the API's `WEB_LINK_PROTOCOLS` check and its link validation.
 */
export function webLinkProblem(value: string): string | undefined {
  // The host must start right after the slashes. Browsers skip extra slashes and read a backslash
  // as a slash, so `https:///host@evil` and `https://\host@evil` must not pass the credentials check.
  if (!/^https?:\/\/[^\s\\/?#]/i.test(value)) {
    return 'Enter a full link that starts with https://';
  }
  if (/^https?:\/\/[^/?#\\]*\\/i.test(value)) {
    return 'Enter a full link that starts with https://';
  }
  if (!/^[^\s<>]*$/.test(value)) {
    return 'Remove the spaces and the < > characters from the link.';
  }
  if (/^https?:\/\/[^/?#]*@/i.test(value)) {
    return 'Remove the user name and password from the link.';
  }
  return SINGLE_LINE_TEXT_PATTERN.test(value)
    ? undefined
    : HIDDEN_CHARACTERS_MESSAGE;
}
