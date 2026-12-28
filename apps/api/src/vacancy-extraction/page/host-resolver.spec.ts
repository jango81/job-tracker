import type { LookupOptions } from 'node:dns';
import {
  FakeDnsServer,
  type FakeDnsZoneEntry,
} from '../../../test/doubles/fake-dns-server.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedLookup } from './guarded-lookup.js';
import { HostResolver } from './host-resolver.js';
import { PublicAddressPolicy } from './public-address.policy.js';

const PUBLIC_IPV4 = '93.184.216.34';
const PUBLIC_IPV6 = '2606:2800:220:1:248:1893:25c8:1946';
const PRIVATE_IPV4 = '10.1.2.3';
const PRIVATE_IPV6 = 'fd00::1';
/** Short query limits, so a silent server fails within a few hundred milliseconds. */
const FAST_OPTIONS = { timeoutMs: 200, tries: 1 } as const;

/** Starts a fake DNS server for the zone and remembers it for `stopAll`. */
async function startDns(
  zone: Record<string, FakeDnsZoneEntry>,
  started: FakeDnsServer[],
): Promise<FakeDnsServer> {
  const server = new FakeDnsServer(new Map(Object.entries(zone)));
  await server.start();
  started.push(server);
  return server;
}

/** Collects the arguments of the lookup callback for one host. */
function lookUp(
  guard: GuardedLookup,
  hostname: string,
  options: LookupOptions,
): Promise<unknown[]> {
  return new Promise((resolve) => {
    guard.forRequest(new AbortController().signal)(
      hostname,
      options,
      (...args) => resolve(args),
    );
  });
}

describe('HostResolver against a fake DNS server', () => {
  const started: FakeDnsServer[] = [];

  afterEach(async () => {
    await Promise.all(started.splice(0).map((server) => server.stop()));
  });

  it('returns the IPv4 and the IPv6 addresses of a host that has both', async () => {
    const server = await startDns(
      { 'jobs.test': { a: [PUBLIC_IPV4], aaaa: [PUBLIC_IPV6] } },
      started,
    );
    const resolver = new HostResolver({
      servers: [server.address],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('jobs.test', new AbortController().signal),
    ).resolves.toEqual([PUBLIC_IPV4, PUBLIC_IPV6]);
  });

  it('resolves a host that has only an A record', async () => {
    const server = await startDns(
      { 'a-only.test': { a: [PUBLIC_IPV4] } },
      started,
    );
    const resolver = new HostResolver({
      servers: [server.address],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('a-only.test', new AbortController().signal),
    ).resolves.toEqual([PUBLIC_IPV4]);
  });

  it('resolves a host that has only an AAAA record', async () => {
    const server = await startDns(
      { 'aaaa-only.test': { aaaa: [PUBLIC_IPV6] } },
      started,
    );
    const resolver = new HostResolver({
      servers: [server.address],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('aaaa-only.test', new AbortController().signal),
    ).resolves.toEqual([PUBLIC_IPV6]);
  });

  it('refuses a host whose name server never answers', async () => {
    const server = await startDns({ 'silent.test': 'silent' }, started);
    const resolver = new HostResolver({
      servers: [server.address],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('silent.test', new AbortController().signal),
    ).rejects.toThrow('host has no address');
  });

  it('refuses an unknown host that the server answers with NXDOMAIN', async () => {
    const server = await startDns({}, started);
    const resolver = new HostResolver({
      servers: [server.address],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('missing.test', new AbortController().signal),
    ).rejects.toThrow('host has no address');
  });

  it('answers localhost names with loopback addresses without a query, also with a trailing dot', async () => {
    const resolver = new HostResolver({
      servers: ['127.0.0.1:1'],
      ...FAST_OPTIONS,
    });

    await expect(
      resolver.resolve('localhost.', new AbortController().signal),
    ).resolves.toEqual(['127.0.0.1', '::1']);
  });

  it('releases a query at once when its signal aborts, without waiting for the time limit', async () => {
    const server = await startDns({ 'silent.test': 'silent' }, started);
    const resolver = new HostResolver({
      servers: [server.address],
      timeoutMs: 10_000,
      tries: 1,
    });
    const controller = new AbortController();
    const reason = new Error('client left');
    const pending = resolver.resolve('silent.test', controller.signal);

    controller.abort(reason);

    await expect(pending).rejects.toBe(reason);
  });
});

describe('GuardedLookup with a fake DNS server', () => {
  const started: FakeDnsServer[] = [];

  afterEach(async () => {
    await Promise.all(started.splice(0).map((server) => server.stop()));
  });

  it('answers every address of both families when all of them are public', async () => {
    const server = await startDns(
      { 'jobs.test': { a: [PUBLIC_IPV4], aaaa: [PUBLIC_IPV6] } },
      started,
    );
    const guard = new GuardedLookup(
      new HostResolver({ servers: [server.address], ...FAST_OPTIONS }),
      new PublicAddressPolicy(),
    );

    await expect(lookUp(guard, 'jobs.test', { all: true })).resolves.toEqual([
      null,
      [
        { address: PUBLIC_IPV4, family: 4 },
        { address: PUBLIC_IPV6, family: 6 },
      ],
    ]);
  });

  it('refuses the whole host when a public A record comes with a private AAAA record', async () => {
    const server = await startDns(
      { 'mixed.test': { a: [PUBLIC_IPV4], aaaa: [PRIVATE_IPV6] } },
      started,
    );
    const guard = new GuardedLookup(
      new HostResolver({ servers: [server.address], ...FAST_OPTIONS }),
      new PublicAddressPolicy(),
    );

    const [error] = await lookUp(guard, 'mixed.test', { all: true });

    expect(error).toBeInstanceOf(PageLoadError);
    expect(error).toMatchObject({
      reason: PageFailureReason.FORBIDDEN_ADDRESS,
    });
  });

  it('refuses a host whose only A record is private', async () => {
    const server = await startDns(
      { 'internal.test': { a: [PRIVATE_IPV4] } },
      started,
    );
    const guard = new GuardedLookup(
      new HostResolver({ servers: [server.address], ...FAST_OPTIONS }),
      new PublicAddressPolicy(),
    );

    const [error] = await lookUp(guard, 'internal.test', { all: true });

    expect(error).toMatchObject({
      reason: PageFailureReason.FORBIDDEN_ADDRESS,
    });
  });

  it('reports a DNS failure when the name server never answers', async () => {
    const server = await startDns({ 'silent.test': 'silent' }, started);
    const guard = new GuardedLookup(
      new HostResolver({ servers: [server.address], ...FAST_OPTIONS }),
      new PublicAddressPolicy(),
    );

    const [error] = await lookUp(guard, 'silent.test', { all: true });

    expect(error).toMatchObject({ reason: PageFailureReason.DNS_FAILURE });
  });
});
