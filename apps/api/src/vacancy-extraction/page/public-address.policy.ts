import { Injectable } from '@nestjs/common';
import { BlockList, isIP } from 'node:net';

/** A CIDR range as `[network, prefix length]`. */
type AddressRange = readonly [network: string, prefix: number];

/** IPv4 ranges that are never public: IANA special-purpose, multicast and reserved. */
const DENIED_IPV4_RANGES: readonly AddressRange[] = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.31.196.0', 24], // AS112
  ['192.52.193.0', 24], // AMT
  ['192.88.99.0', 24], // deprecated 6to4 relay
  ['192.168.0.0', 16], // private
  ['192.175.48.0', 24], // AS112
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
];

/** The only IPv6 range with public unicast addresses. */
const GLOBAL_UNICAST_IPV6_RANGE: AddressRange = ['2000::', 3];

/** Special-purpose ranges inside {@link GLOBAL_UNICAST_IPV6_RANGE}. */
const DENIED_IPV6_RANGES: readonly AddressRange[] = [
  ['2001::', 23], // IETF protocol assignments, Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, embeds an IPv4 address
  ['2620:4f:8000::', 48], // AS112
  ['3fff::', 20], // documentation
];

/**
 * Decides which IP addresses the server may connect to when it fetches a URL given by
 * a user. It fails closed: anything that is not a plain public IPv4 or IPv6 address is
 * denied, so a link can never reach the server itself, its private network or the
 * cloud metadata service.
 */
@Injectable()
export class PublicAddressPolicy {
  private readonly deniedIpv4 = this.buildList(DENIED_IPV4_RANGES, 'ipv4');
  private readonly deniedIpv6 = this.buildList(DENIED_IPV6_RANGES, 'ipv6');
  private readonly globalUnicastIpv6 = this.buildList(
    [GLOBAL_UNICAST_IPV6_RANGE],
    'ipv6',
  );

  /**
   * Checks one IP address. It never throws.
   *
   * @param address - IP address in its standard text form, without brackets. Host names,
   * decimal, hex or octal IPv4 notations and addresses with a zone id are denied.
   * @returns `true` only when the address is public.
   */
  isAllowed(address: string): boolean {
    // `isIP` accepts a zone id, which names a local interface.
    if (address.includes('%')) {
      return false;
    }
    switch (isIP(address)) {
      case 4:
        return !this.deniedIpv4.check(address, 'ipv4');
      case 6:
        return (
          this.globalUnicastIpv6.check(address, 'ipv6') &&
          !this.deniedIpv6.check(address, 'ipv6')
        );
      default:
        return false;
    }
  }

  private buildList(
    ranges: readonly AddressRange[],
    family: 'ipv4' | 'ipv6',
  ): BlockList {
    const list = new BlockList();
    for (const [network, prefix] of ranges) {
      list.addSubnet(network, prefix, family);
    }
    return list;
  }
}
