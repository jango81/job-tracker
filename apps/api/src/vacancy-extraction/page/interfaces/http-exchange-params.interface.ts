import type { LookupFunction } from 'node:net';

/** Everything one `HttpExchange` needs. */
export interface HttpExchangeParams {
  /** Checked URL; a literal IP host has already passed the address policy. */
  readonly url: URL;
  /** Address lookup that hands over only checked addresses. */
  readonly lookup: LookupFunction;
  readonly accept: string;
  readonly allowedContentTypes?: readonly string[];
  readonly maxBodyBytes: number;
  readonly signal: AbortSignal;
}
