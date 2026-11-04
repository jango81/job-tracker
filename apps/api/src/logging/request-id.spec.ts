import { resolveRequestId } from './request-id.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VALID_REQUEST_ID = 'client-req_42.abc';

describe('resolveRequestId', () => {
  it('reuses a valid caller-supplied id', () => {
    expect(resolveRequestId(VALID_REQUEST_ID)).toBe(VALID_REQUEST_ID);
  });

  it('generates a UUID when the header is missing', () => {
    expect(resolveRequestId(undefined)).toMatch(UUID_PATTERN);
  });

  it('generates a UUID when the id contains a line break', () => {
    expect(resolveRequestId('abc\nfake-log-line')).toMatch(UUID_PATTERN);
  });

  it('generates a UUID when the id is longer than 128 characters', () => {
    expect(resolveRequestId('a'.repeat(129))).toMatch(UUID_PATTERN);
  });

  it('uses the first value when the header is repeated', () => {
    expect(resolveRequestId([VALID_REQUEST_ID, 'second-id'])).toBe(
      VALID_REQUEST_ID,
    );
  });
});
