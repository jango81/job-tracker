import { applyDecorators } from '@nestjs/common';
import { IsString, IsUrl, Matches, MaxLength } from 'class-validator';
import {
  SINGLE_LINE_TEXT_MESSAGE,
  SINGLE_LINE_TEXT_PATTERN,
} from '../validation/text-patterns.js';
import { WEB_LINK_PROTOCOLS } from '../validation/web-link.js';
import { Trim } from './trim.decorator.js';

/**
 * Validates a user-supplied web link: the value is trimmed, then it must be a
 * single-line string of at most `maxLength` characters and an absolute `http` or
 * `https` URL ({@link WEB_LINK_PROTOCOLS}).
 *
 * Credentials (`user:pass@host`, `user@host`) are rejected, so a link cannot pose as
 * another site when displayed (`https://linkedin.com@evil.com`). Internal hosts such
 * as `127.0.0.1` or `169.254.169.254` are accepted on purpose: the API never fetches
 * the link. Any future server-side fetch must block private, loopback and link-local
 * addresses.
 *
 * It does not decide whether the field is optional or nullable; combine it with
 * `@IsOptional()` where `null` or a missing value is allowed.
 *
 * @param maxLength - Longest accepted link; must match the column size.
 */
export function IsWebLink(maxLength: number): PropertyDecorator {
  // `applyDecorators` applies the list in order, while stacked decorators apply
  // bottom-up. The list is the reverse of the reading order
  // `@Trim @IsString @MaxLength @Matches @IsUrl`, so validators register (and report
  // errors) in the same order as the equivalent stack.
  return applyDecorators(
    IsUrl({
      protocols: [...WEB_LINK_PROTOCOLS],
      require_protocol: true,
      disallow_auth: true,
    }),
    Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE }),
    MaxLength(maxLength),
    IsString(),
    Trim(),
  );
}
