import { LoopbackEndpointCheck } from './loopback-endpoint.check.js';

describe('LoopbackEndpointCheck.requireLoopback', () => {
  const check = new LoopbackEndpointCheck();

  it.each([
    ['http://localhost:8333', 'http://localhost:8333'],
    ['http://127.0.0.1:18333', 'http://127.0.0.1:18333'],
    ['  http://localhost:8333//  ', 'http://localhost:8333'],
  ])(
    'accepts the loopback endpoint "%s" and returns "%s"',
    (endpoint, expected) => {
      expect(check.requireLoopback(endpoint)).toBe(expected);
    },
  );

  it.each([
    ['a public https host', 'https://s3.example.test'],
    ['a lookalike of localhost', 'http://localhost.evil.com:8333'],
    ['a Compose service name', 'http://seaweedfs:8333'],
    ['an IPv6 loopback literal', 'http://[::1]:8333'],
    ['text that is not a URL', 'not a url'],
    ['an empty value', ''],
  ])('refuses %s', (_case, endpoint) => {
    expect(() => check.requireLoopback(endpoint)).toThrow(
      /S3_ENDPOINT must point to localhost or 127\.0\.0\.1/,
    );
  });

  it('never includes the refused endpoint in the message', () => {
    const endpoint = 'https://user:storage-secret-value@s3.example.test';

    expect(() => check.requireLoopback(endpoint)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('storage-secret-value'),
      }),
    );
  });
});
