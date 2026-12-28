import type { LookupOptions } from 'node:dns';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedLookup } from './guarded-lookup.js';
import { PublicAddressPolicy } from './public-address.policy.js';

const PUBLIC_IPV4 = '1.1.1.1';
const PUBLIC_IPV6 = '2606:4700:4700::1111';

/** Collects the arguments the callback gets. */
function lookUp(
  addresses: string[],
  options: LookupOptions,
): Promise<unknown[]> {
  const resolver = { resolve: () => Promise.resolve(addresses) };
  const guard = new GuardedLookup(resolver, new PublicAddressPolicy());
  return new Promise((resolve) => {
    guard.forRequest(new AbortController().signal)(
      'jobs.test',
      options,
      (...args) => resolve(args),
    );
  });
}

describe('GuardedLookup.forRequest', () => {
  it('answers with every address when all are requested', async () => {
    await expect(
      lookUp([PUBLIC_IPV6, PUBLIC_IPV4], { all: true }),
    ).resolves.toEqual([
      null,
      [
        { address: PUBLIC_IPV6, family: 6 },
        { address: PUBLIC_IPV4, family: 4 },
      ],
    ]);
  });

  it('answers with the first address in the single form', async () => {
    await expect(lookUp([PUBLIC_IPV6, PUBLIC_IPV4], {})).resolves.toEqual([
      null,
      PUBLIC_IPV6,
      6,
    ]);
  });

  it.each([{ all: true }, { all: false }])(
    'refuses a host with one private address for %o',
    async (options) => {
      await expect(lookUp([PUBLIC_IPV4, '10.0.0.1'], options)).resolves.toEqual(
        [new PageLoadError(PageFailureReason.FORBIDDEN_ADDRESS), []],
      );
    },
  );
});
