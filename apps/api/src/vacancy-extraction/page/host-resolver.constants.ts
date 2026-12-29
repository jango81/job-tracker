import type { HostResolverOptions } from './interfaces/host-resolver-options.interface.js';

/**
 * Injection token of {@link HostResolverOptions}. The module that provides `HostResolver`
 * must provide this token too; production uses {@link DEFAULT_HOST_RESOLVER_OPTIONS}.
 */
export const HOST_RESOLVER_OPTIONS = Symbol('HOST_RESOLVER_OPTIONS');

/**
 * Production settings: the system's servers, 2 tries and a 1 s time limit per try. The A and
 * the AAAA queries run at once, so they do not add up. The resolver may wait longer on later
 * tries (it backs off) and it goes through each server in turn, so a page host can take several
 * seconds to answer; the page read's own 10 s limit bounds the whole read, and an abort cancels
 * the queries at once.
 */
export const DEFAULT_HOST_RESOLVER_OPTIONS: HostResolverOptions = {
  servers: null,
  timeoutMs: 1_000,
  tries: 2,
};

/** Addresses of `localhost` names. They are answered without DNS and refused as loopback. */
export const LOCALHOST_ADDRESSES: readonly string[] = ['127.0.0.1', '::1'];
