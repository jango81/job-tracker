import { ClientIpNormalizer } from './client-ip.normalizer.js';

describe('ClientIpNormalizer', () => {
  const normalizer = new ClientIpNormalizer();

  it.each(['203.0.113.10', '2001:db8::1', '::ffff:127.0.0.1'])(
    'keeps the IP address %s unchanged',
    (ip) => {
      expect(normalizer.normalize(ip)).toBe(ip);
    },
  );

  it.each([
    { label: 'a missing value', ip: undefined },
    { label: 'the text "unknown"', ip: 'unknown' },
    { label: 'an empty string', ip: '' },
    { label: 'an address with a port', ip: '203.0.113.10:8080' },
    { label: 'an IPv6 address with a zone id', ip: 'fe80::1%eth0' },
    {
      label: 'a value with a zone id after an IPv4 address',
      ip: '203.0.113.10%1',
    },
  ])('returns undefined for $label', ({ ip }) => {
    expect(normalizer.normalize(ip)).toBeUndefined();
  });
});
