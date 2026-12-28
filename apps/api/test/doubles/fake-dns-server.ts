import { createSocket, type RemoteInfo, type Socket } from 'node:dgram';

/** Record types the fake answers. */
const TYPE_A = 1;
const TYPE_AAAA = 28;
/** Response codes of DNS. */
const RCODE_NO_ERROR = 0;
const RCODE_NXDOMAIN = 3;
/** Standard response flags: QR, RD and RA set. */
const RESPONSE_FLAGS = 0x8180;
/** Offset of the first question in a DNS message, after the 12-byte header. */
const QUESTION_OFFSET = 12;
/** Seconds the fake puts into every answer. */
const TTL_SECONDS = 60;

/** What the fake knows about one name: addresses per family, or `silent` for no answer at all. */
export type FakeDnsZoneEntry =
  | 'silent'
  | { readonly a?: readonly string[]; readonly aaaa?: readonly string[] };

/**
 * A DNS server on the loopback interface for resolver tests. It answers A and AAAA questions from a
 * fixed zone: a name missing from the zone gets NXDOMAIN, a name without addresses of the asked
 * family gets an empty answer, and a `silent` name gets no answer at all.
 */
export class FakeDnsServer {
  private readonly socket: Socket = createSocket('udp4');
  private port = 0;

  /** @param zone - Names the server answers for, in lowercase without a trailing dot. */
  constructor(private readonly zone: ReadonlyMap<string, FakeDnsZoneEntry>) {}

  /** Starts listening on a free loopback UDP port. */
  async start(): Promise<void> {
    this.socket.on('message', (query, remote) => this.answer(query, remote));
    await new Promise<void>((resolve) => {
      this.socket.bind(0, '127.0.0.1', () => resolve());
    });
    this.port = this.socket.address().port;
  }

  /** The server as `ip:port`, for `HostResolverOptions.servers`. */
  get address(): string {
    return `127.0.0.1:${this.port}`;
  }

  /** Stops listening. */
  async stop(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.socket.close(() => resolve());
    });
  }

  private answer(query: Buffer, remote: RemoteInfo): void {
    const { name, end } = readName(query, QUESTION_OFFSET);
    const type = query.readUInt16BE(end);
    const questionEnd = end + 4;
    const entry = this.zone.get(name);
    if (entry === 'silent') {
      return;
    }
    if (entry === undefined) {
      this.send(query, questionEnd, RCODE_NXDOMAIN, [], remote, type);
      return;
    }
    const rdatas =
      type === TYPE_A
        ? (entry.a ?? []).map(ipv4Bytes)
        : type === TYPE_AAAA
          ? (entry.aaaa ?? []).map(ipv6Bytes)
          : [];
    this.send(query, questionEnd, RCODE_NO_ERROR, rdatas, remote, type);
  }

  private send(
    query: Buffer,
    questionEnd: number,
    rcode: number,
    rdatas: Buffer[],
    remote: RemoteInfo,
    type: number,
  ): void {
    const header = Buffer.alloc(QUESTION_OFFSET);
    header.writeUInt16BE(query.readUInt16BE(0), 0);
    header.writeUInt16BE(RESPONSE_FLAGS | rcode, 2);
    header.writeUInt16BE(1, 4);
    header.writeUInt16BE(rdatas.length, 6);
    const answers = rdatas.map((rdata) => resourceRecord(type, rdata));
    const message = Buffer.concat([
      header,
      query.subarray(QUESTION_OFFSET, questionEnd),
      ...answers,
    ]);
    this.socket.send(message, remote.port, remote.address);
  }
}

/** Reads a host name at `offset` (labels without compression), and the offset after it. */
function readName(
  message: Buffer,
  offset: number,
): { name: string; end: number } {
  const labels: string[] = [];
  let position = offset;
  for (;;) {
    const length = message.readUInt8(position);
    if (length === 0) {
      return { name: labels.join('.').toLowerCase(), end: position + 1 };
    }
    labels.push(
      message.subarray(position + 1, position + 1 + length).toString('ascii'),
    );
    position += 1 + length;
  }
}

/** One answer record whose name points at the question name (compression pointer to offset 12). */
function resourceRecord(type: number, rdata: Buffer): Buffer {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0xc00c, 0);
  head.writeUInt16BE(type, 2);
  head.writeUInt16BE(1, 4);
  head.writeUInt32BE(TTL_SECONDS, 6);
  head.writeUInt16BE(rdata.length, 10);
  return Buffer.concat([head, rdata]);
}

function ipv4Bytes(address: string): Buffer {
  return Buffer.from(address.split('.').map(Number));
}

/** Expands an IPv6 address with `::` into its 16 bytes. */
function ipv6Bytes(address: string): Buffer {
  const [head = '', tail] = address.split('::');
  const headGroups = head === '' ? [] : head.split(':');
  const tailGroups = tail === undefined || tail === '' ? [] : tail.split(':');
  const zeros = Array.from(
    { length: 8 - headGroups.length - tailGroups.length },
    () => '0',
  );
  const bytes = Buffer.alloc(16);
  [...headGroups, ...zeros, ...tailGroups].forEach((group, index) => {
    bytes.writeUInt16BE(Number.parseInt(group, 16), index * 2);
  });
  return bytes;
}
