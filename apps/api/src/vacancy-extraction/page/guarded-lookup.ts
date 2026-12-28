import { Injectable } from '@nestjs/common';
import type { LookupAddress } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { HostResolver } from './host-resolver.js';
import { PublicAddressPolicy } from './public-address.policy.js';

/**
 * Address lookup for outbound sockets. The socket connects to exactly the addresses that
 * were checked here, with no second resolution in between, so a host that changes its
 * DNS answer (DNS rebinding) gains nothing.
 */
@Injectable()
export class GuardedLookup {
  constructor(
    private readonly resolver: HostResolver,
    private readonly policy: PublicAddressPolicy,
  ) {}

  /**
   * Implements the `lookup` option of `node:net`. It answers with a list when the socket
   * asks for all addresses (`autoSelectFamily`) and with the first address otherwise.
   * Failures are reported as a `PageLoadError`.
   *
   * Node.js never calls it for a literal IP host; `PageUrlValidator` checks those.
   */
  readonly lookup: LookupFunction = (hostname, options, callback) => {
    void this.answer(hostname, options.all === true, callback);
  };

  private async answer(
    hostname: string,
    all: boolean,
    callback: Parameters<LookupFunction>[2],
  ): Promise<void> {
    const outcome = await this.resolveChecked(hostname);
    if (outcome instanceof PageLoadError) {
      callback(outcome, []);
      return;
    }
    if (all) {
      callback(null, [...outcome]);
      return;
    }
    const [first] = outcome;
    callback(null, first.address, first.family);
  }

  /** One forbidden address refuses the whole host: it is never a legitimate public site. */
  private async resolveChecked(
    hostname: string,
  ): Promise<[LookupAddress, ...LookupAddress[]] | PageLoadError> {
    let addresses: string[];
    try {
      addresses = await this.resolver.resolve(hostname);
    } catch {
      return new PageLoadError(PageFailureReason.DNS_FAILURE);
    }
    if (!addresses.every((address) => this.policy.isAllowed(address))) {
      return new PageLoadError(PageFailureReason.FORBIDDEN_ADDRESS);
    }
    const [first, ...rest] = addresses.map((address) => ({
      address,
      family: isIP(address),
    }));
    return first === undefined
      ? new PageLoadError(PageFailureReason.DNS_FAILURE)
      : [first, ...rest];
  }
}
