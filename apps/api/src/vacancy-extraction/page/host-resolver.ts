import { Injectable } from '@nestjs/common';
import { lookup } from 'node:dns/promises';

/** Resolves host names through the operating system. */
@Injectable()
export class HostResolver {
  /**
   * @param hostname - Host name to resolve.
   * @returns Every IPv4 and IPv6 address of the host, in the order of the resolver.
   * @throws Error of `node:dns` when the host cannot be resolved.
   */
  async resolve(hostname: string): Promise<string[]> {
    const records = await lookup(hostname, { all: true, order: 'verbatim' });
    return records.map(({ address }) => address);
  }
}
