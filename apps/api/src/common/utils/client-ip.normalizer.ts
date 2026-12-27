import { isIP } from 'node:net';

/**
 * Decides which client IP is safe to store with a session. Express reports `request.ip`
 * as the socket address, or, with trust proxy, as the leftmost `X-Forwarded-For` entry,
 * which can be any text. Only a plain IPv4 or IPv6 address passes, so a malformed value
 * can never make the session insert fail (the `inet` column rejects other text).
 */
export class ClientIpNormalizer {
  /**
   * @param ip - `request.ip` as Express reports it.
   * @returns The address, or `undefined` when it is not an IP address or is an IPv6
   * address with a zone id (`fe80::1%eth0`). A zone id names a local interface and means
   * nothing to the database, so it is dropped with the rest.
   */
  normalize(ip: string | undefined): string | undefined {
    if (ip === undefined || ip.includes('%') || isIP(ip) === 0) {
      return undefined;
    }
    return ip;
  }
}
