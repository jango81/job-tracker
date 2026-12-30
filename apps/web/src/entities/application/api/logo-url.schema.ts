import { z } from 'zod';
import { parseWebLink } from '@/shared/lib';

/**
 * The `logoUrl` of an application or a board card: the public address of its saved logo, or `null`.
 * Only an absolute http or https address is kept. A missing field (older API versions), `null`, a
 * malformed value or a `javascript:` value becomes `null`, so a bad logo hides the logo and never
 * fails the response. The logo is decorative, so no error is logged.
 */
export const logoUrlSchema = z
  .string()
  .nullable()
  .catch(null)
  .transform((value) => {
    if (value === null) return null;
    // The normalised address: the raw text could mean something else in a browser (`https:api/x` is
    // a path of the page's own host), so the checked URL is returned, not the string.
    return parseWebLink(value)?.href ?? null;
  });
