import { Inject, Injectable, Optional } from '@nestjs/common';
import { Resolver } from 'node:dns/promises';
import {
  DEFAULT_HOST_RESOLVER_OPTIONS,
  HOST_RESOLVER_OPTIONS,
  LOCALHOST_ADDRESSES,
} from './host-resolver.constants.js';
import type { HostResolverOptions } from './interfaces/host-resolver-options.interface.js';
import { HostAddressResolver } from './host-address-resolver.js';

/** Thrown when a host has neither an IPv4 nor an IPv6 address. */
const NO_ADDRESS_MESSAGE = 'host has no address';

/**
 * Resolves page hosts to addresses of both families. It uses a `Resolver` of its own for every
 * call, so it can be cancelled: an abort cancels the queries of this call only and releases them
 * at once. A `dns.lookup` call would keep a worker thread of the process until the system gave up.
 */
@Injectable()
export class HostResolver extends HostAddressResolver {
  /**
   * @param options - Servers, time limit and tries of the DNS queries.
   */
  constructor(
    @Optional()
    @Inject(HOST_RESOLVER_OPTIONS)
    private readonly options: HostResolverOptions = DEFAULT_HOST_RESOLVER_OPTIONS,
  ) {
    super();
  }

  /**
   * Asks for the A and the AAAA records together. The host resolves when either family has
   * addresses. `localhost` names (with or without a trailing dot) get the loopback addresses
   * without a query, so they are refused like any other loopback address.
   *
   * @param hostname - Host name to resolve.
   * @param signal - Cancels the queries when it aborts.
   * @returns Every address of the host, IPv4 first, in the order of the resolver.
   * @throws Error when neither family has an address, or when the signal aborts (its reason).
   */
  async resolve(hostname: string, signal: AbortSignal): Promise<string[]> {
    signal.throwIfAborted();
    const name = hostname.toLowerCase().replace(/\.$/, '');
    if (name === 'localhost' || name.endsWith('.localhost')) {
      return [...LOCALHOST_ADDRESSES];
    }
    const resolver = this.createResolver();
    const cancel = (): void => resolver.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const [ipv4, ipv6] = await Promise.all([
        this.answerOrNone(() => resolver.resolve4(name)),
        this.answerOrNone(() => resolver.resolve6(name)),
      ]);
      signal.throwIfAborted();
      const addresses = [...ipv4, ...ipv6];
      if (addresses.length === 0) {
        throw new Error(NO_ADDRESS_MESSAGE);
      }
      return addresses;
    } finally {
      signal.removeEventListener('abort', cancel);
      resolver.cancel();
    }
  }

  /** A failed query of one family counts as no address; the other family can still answer. */
  private async answerOrNone(ask: () => Promise<string[]>): Promise<string[]> {
    try {
      return await ask();
    } catch {
      return [];
    }
  }

  /** A new resolver with the configured servers, time limit and tries. */
  private createResolver(): Resolver {
    const resolver = new Resolver({
      timeout: this.options.timeoutMs,
      tries: this.options.tries,
    });
    if (this.options.servers !== null) {
      resolver.setServers([...this.options.servers]);
    }
    return resolver;
  }
}
