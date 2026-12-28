/** Settings of the DNS queries that check a page host. */
export interface HostResolverOptions {
  /** DNS servers as `ip` or `ip:port`; `null` takes the system's servers. */
  readonly servers: readonly string[] | null;

  /** Time limit of one DNS query attempt, in milliseconds. */
  readonly timeoutMs: number;

  /** Attempts per DNS server before a query gives up. */
  readonly tries: number;
}
