/** Resolves a page host to the addresses the socket may connect to. */
export abstract class HostAddressResolver {
  /**
   * @param hostname - Host name to resolve.
   * @param signal - Cancels the lookup when it aborts.
   * @returns Every address of the host.
   * @throws Error when the host has no address, or the signal's reason when it aborts.
   */
  abstract resolve(hostname: string, signal: AbortSignal): Promise<string[]>;
}
