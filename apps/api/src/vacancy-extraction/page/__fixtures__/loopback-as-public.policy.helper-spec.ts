import { PublicAddressPolicy } from '../public-address.policy.js';

/** Address of the local test servers. */
export const LOOPBACK = '127.0.0.1';

/** Treats the address of the local test servers as public; the rest is the real policy. */
export class LoopbackAsPublicPolicy extends PublicAddressPolicy {
  override isAllowed(address: string): boolean {
    return address === LOOPBACK || super.isAllowed(address);
  }
}
