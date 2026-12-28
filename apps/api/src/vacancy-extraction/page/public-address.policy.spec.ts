import { PublicAddressPolicy } from './public-address.policy.js';

describe('PublicAddressPolicy.isAllowed', () => {
  const policy = new PublicAddressPolicy();

  it.each([
    '1.1.1.1',
    '8.8.8.8',
    '93.184.215.14',
    '2606:4700:4700::1111',
    '2A00:1450:4026:0803:0000:0000:0000:200E',
  ])('allows the public address %s', (address) => {
    expect(policy.isAllowed(address)).toBe(true);
  });

  it.each([
    { range: '0.0.0.0/8', first: '0.0.0.0', last: '0.255.255.255' },
    { range: '10.0.0.0/8', first: '10.0.0.0', last: '10.255.255.255' },
    { range: '100.64.0.0/10', first: '100.64.0.0', last: '100.127.255.255' },
    { range: '127.0.0.0/8', first: '127.0.0.0', last: '127.255.255.255' },
    { range: '169.254.0.0/16', first: '169.254.0.0', last: '169.254.255.255' },
    { range: '172.16.0.0/12', first: '172.16.0.0', last: '172.31.255.255' },
    { range: '192.0.0.0/24', first: '192.0.0.0', last: '192.0.0.255' },
    { range: '192.0.2.0/24', first: '192.0.2.0', last: '192.0.2.255' },
    { range: '192.31.196.0/24', first: '192.31.196.0', last: '192.31.196.255' },
    { range: '192.52.193.0/24', first: '192.52.193.0', last: '192.52.193.255' },
    { range: '192.88.99.0/24', first: '192.88.99.0', last: '192.88.99.255' },
    { range: '192.168.0.0/16', first: '192.168.0.0', last: '192.168.255.255' },
    { range: '192.175.48.0/24', first: '192.175.48.0', last: '192.175.48.255' },
    { range: '198.18.0.0/15', first: '198.18.0.0', last: '198.19.255.255' },
    { range: '198.51.100.0/24', first: '198.51.100.0', last: '198.51.100.255' },
    { range: '203.0.113.0/24', first: '203.0.113.0', last: '203.0.113.255' },
    { range: '224.0.0.0/4', first: '224.0.0.0', last: '239.255.255.255' },
    { range: '240.0.0.0/4', first: '240.0.0.0', last: '255.255.255.255' },
    {
      range: '2001::/23',
      first: '2001::',
      last: '2001:1ff:ffff:ffff:ffff:ffff:ffff:ffff',
    },
    {
      range: '2001:db8::/32',
      first: '2001:db8::',
      last: '2001:db8:ffff:ffff:ffff:ffff:ffff:ffff',
    },
    {
      range: '2002::/16',
      first: '2002::',
      last: '2002:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    },
    {
      range: '2620:4f:8000::/48',
      first: '2620:4f:8000::',
      last: '2620:4f:8000:ffff:ffff:ffff:ffff:ffff',
    },
    {
      range: '3fff::/20',
      first: '3fff::',
      last: '3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff',
    },
  ])('denies both ends of $range', ({ first, last }) => {
    expect(policy.isAllowed(first)).toBe(false);
    expect(policy.isAllowed(last)).toBe(false);
  });

  it.each([
    '1.0.0.0',
    '9.255.255.255',
    '11.0.0.0',
    '100.63.255.255',
    '100.128.0.0',
    '126.255.255.255',
    '128.0.0.0',
    '169.253.255.255',
    '169.255.0.0',
    '172.15.255.255',
    '172.32.0.0',
    '191.255.255.255',
    '192.0.1.0',
    '192.0.1.255',
    '192.0.3.0',
    '192.31.195.255',
    '192.31.197.0',
    '192.52.192.255',
    '192.52.194.0',
    '192.88.98.255',
    '192.88.100.0',
    '192.167.255.255',
    '192.169.0.0',
    '192.175.47.255',
    '192.175.49.0',
    '198.17.255.255',
    '198.20.0.0',
    '198.51.99.255',
    '198.51.101.0',
    '203.0.112.255',
    '203.0.114.0',
    '223.255.255.255',
    '2000::',
    '2000:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    '2001:200::',
    '2001:db7:ffff:ffff:ffff:ffff:ffff:ffff',
    '2001:db9::',
    '2001:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    '2003::',
    '2620:4f:7fff:ffff:ffff:ffff:ffff:ffff',
    '2620:4f:8001::',
    '3ffe:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    '3fff:1000::',
    '3fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
  ])('allows %s, which borders a denied range', (address) => {
    expect(policy.isAllowed(address)).toBe(true);
  });

  it.each([
    { label: 'IPv4 loopback', address: '127.0.0.1' },
    { label: 'the cloud metadata service', address: '169.254.169.254' },
    { label: 'the unspecified IPv6 address', address: '::' },
    { label: 'IPv6 loopback', address: '::1' },
    {
      label: 'expanded IPv6 loopback',
      address: '0:0:0:0:0:0:0:1',
    },
    { label: 'an IPv4-compatible address', address: '::8.8.8.8' },
    { label: 'IPv4-mapped loopback', address: '::ffff:127.0.0.1' },
    { label: 'IPv4-mapped loopback in hex', address: '::ffff:7f00:1' },
    { label: 'an IPv4-mapped public address', address: '::ffff:8.8.8.8' },
    {
      label: 'an IPv4-mapped public address in hex',
      address: '::ffff:808:808',
    },
    { label: 'NAT64', address: '64:ff9b::808:808' },
    { label: 'NAT64 in dotted form', address: '64:ff9b::8.8.8.8' },
    { label: 'local-use NAT64', address: '64:ff9b:1::1' },
    { label: 'the discard-only prefix', address: '100::1' },
    {
      label: 'the last address before 2000::/3',
      address: '1fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    },
    { label: 'the first address after 2000::/3', address: '4000::' },
    { label: 'segment routing', address: '5f00::1' },
    { label: 'a unique local address', address: 'fc00::1' },
    { label: 'the metadata service over IPv6', address: 'fd00:ec2::254' },
    { label: 'a link-local address', address: 'fe80::1' },
    { label: 'a site-local address', address: 'fec0::1' },
    { label: 'multicast', address: 'ff02::1' },
  ])('denies $label ($address)', ({ address }) => {
    expect(policy.isAllowed(address)).toBe(false);
  });

  it.each([
    { label: 'an empty string', address: '' },
    { label: 'a host name', address: 'localhost' },
    { label: 'a decimal number', address: '134744072' },
    { label: 'a hex number', address: '0x08080808' },
    { label: 'octal parts', address: '010.010.010.010' },
    { label: 'a short form', address: '8.8' },
    { label: 'an address with a port', address: '8.8.8.8:80' },
    { label: 'surrounding whitespace', address: ' 8.8.8.8 ' },
    { label: 'a trailing line break', address: '8.8.8.8\n' },
    { label: 'a trailing null character', address: '8.8.8.8\0' },
    { label: 'a CIDR range', address: '8.8.8.0/24' },
    { label: 'a bracketed IPv6 address', address: '[2606:4700:4700::1111]' },
    { label: 'a zone id', address: '2606:4700:4700::1111%eth0' },
    { label: 'an empty zone id', address: '2606:4700:4700::1111%' },
  ])('denies $label', ({ address }) => {
    expect(policy.isAllowed(address)).toBe(false);
  });
});
