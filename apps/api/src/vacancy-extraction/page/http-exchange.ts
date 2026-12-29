import { isUtf8 } from 'node:buffer';
import {
  Agent as HttpAgent,
  request as httpRequest,
  type ClientRequest,
  type IncomingMessage,
} from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import type { LookupFunction, Socket } from 'node:net';
import { BodyBuffer } from './body-buffer.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { HttpExchangeResult } from './interfaces/http-exchange-result.interface.js';
import { PAGE_LOADER_USER_AGENT } from './page.constants.js';

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([
  301, 302, 303, 307, 308,
]);
const SWITCHING_PROTOCOLS = 101;
/** Most 1xx answers before the real one; servers send one or two (100, 103). */
const MAX_INFORMATIONAL_RESPONSES = 10;

/** Everything one `HttpExchange` needs. */
interface HttpExchangeParams {
  /** Checked URL; a literal IP host has already passed the address policy. */
  readonly url: URL;
  /** Address lookup that hands over only checked addresses. */
  readonly lookup: LookupFunction;
  readonly accept: string;
  readonly allowedContentTypes?: readonly string[];
  readonly maxBodyBytes: number;
  readonly signal: AbortSignal;
}

/**
 * One GET request and its response, without following redirects. It holds the state of a
 * single request, so `GuardedHttpClient` creates one per hop and calls `run` once.
 *
 * The first outcome wins and destroys the socket. The `error` listeners stay attached
 * after that, because a late socket error without a listener would crash the process.
 */
export class HttpExchange {
  private readonly secure: boolean;
  private request: ClientRequest;
  private resolve: (result: HttpExchangeResult) => void;
  private reject: (reason: unknown) => void;
  private settled = false;
  private handshaking = false;
  private informationalResponses = 0;

  constructor(private readonly params: HttpExchangeParams) {
    this.secure = params.url.protocol === 'https:';
  }

  /**
   * Sends the request and reads the response.
   *
   * @returns The redirect target or the final 2xx response.
   * @throws PageLoadError when the request fails or the response is refused.
   * @throws The abort reason of the signal, unchanged, when it is aborted.
   */
  async run(): Promise<HttpExchangeResult> {
    this.params.signal.throwIfAborted();
    return await new Promise<HttpExchangeResult>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
      this.request = this.createRequest();
      this.params.signal.addEventListener('abort', this.onAbort);
      this.listen();
      this.request.end();
    });
  }

  private createRequest(): ClientRequest {
    const { url, lookup, accept } = this.params;
    const options = {
      method: 'GET',
      protocol: url.protocol,
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port,
      path: `${url.pathname}${url.search}`,
      lookup,
      headers: {
        'User-Agent': PAGE_LOADER_USER_AGENT,
        Accept: accept,
        'Accept-Encoding': 'identity',
      },
    };
    // A fresh agent: no pooled socket that skipped the lookup, and no proxy that the
    // global agent may take from the environment.
    return this.secure
      ? httpsRequest({
          ...options,
          agent: new HttpsAgent({ keepAlive: false }),
          // Explicit, so NODE_TLS_REJECT_UNAUTHORIZED=0 cannot turn it off.
          rejectUnauthorized: true,
        })
      : httpRequest({ ...options, agent: new HttpAgent({ keepAlive: false }) });
  }

  private listen(): void {
    this.request.on('socket', (socket) => this.trackHandshake(socket));
    this.request.on('error', (error) => this.failWith(error));
    this.request.on('response', (response) => this.onResponse(response));
    this.request.on('information', ({ statusCode }) =>
      this.countInformational(statusCode),
    );
    // Without this listener a 101 answer leaves the request pending.
    this.request.on('upgrade', (_response, socket) => {
      socket.on('error', () => undefined);
      socket.destroy();
      this.refuse(PageFailureReason.BAD_STATUS, SWITCHING_PROTOCOLS);
    });
    // Last resort: whatever closes the connection also settles the promise.
    this.request.on('close', () =>
      this.refuse(PageFailureReason.CONNECTION_FAILURE),
    );
  }

  /** Endless 1xx answers would keep the event loop busy without counting as a body. */
  private countInformational(status: number): void {
    this.informationalResponses += 1;
    if (this.informationalResponses > MAX_INFORMATIONAL_RESPONSES) {
      this.refuse(PageFailureReason.BAD_STATUS, status);
    }
  }

  private trackHandshake(socket: Socket): void {
    if (this.secure) {
      socket.once('connect', () => (this.handshaking = true));
      socket.once('secureConnect', () => (this.handshaking = false));
    }
  }

  private onResponse(response: IncomingMessage): void {
    response.on('error', (error) => this.failWith(error));
    const status = response.statusCode ?? 0;
    if (REDIRECT_STATUSES.has(status)) {
      this.onRedirect(response);
      return;
    }
    if (status < 200 || status > 299) {
      this.refuse(PageFailureReason.BAD_STATUS, status);
      return;
    }
    const refusal = this.checkHeaders(response);
    if (refusal !== undefined) {
      this.refuse(refusal);
      return;
    }
    this.readBody(response);
  }

  private onRedirect(response: IncomingMessage): void {
    const { location } = response.headers;
    if (location === undefined || location === '') {
      this.refuse(PageFailureReason.INVALID_REDIRECT);
      return;
    }
    this.succeed({ kind: 'redirect', location: this.decodeHeader(location) });
  }

  /** Node.js reads header bytes as latin1, but servers send raw UTF-8 paths too. */
  private decodeHeader(value: string): string {
    const bytes = Buffer.from(value, 'latin1');
    return isUtf8(bytes) ? bytes.toString('utf8') : value;
  }

  private checkHeaders({
    headers,
  }: IncomingMessage): PageFailureReason | undefined {
    const encoding = headers['content-encoding']?.trim().toLowerCase() ?? '';
    if (encoding !== '' && encoding !== 'identity') {
      return PageFailureReason.UNSUPPORTED_ENCODING;
    }
    if (!this.isContentTypeAllowed(headers['content-type'])) {
      return PageFailureReason.UNSUPPORTED_CONTENT_TYPE;
    }
    if (Number(headers['content-length'] ?? 0) > this.params.maxBodyBytes) {
      return PageFailureReason.TOO_LARGE;
    }
    return undefined;
  }

  private isContentTypeAllowed(contentType = ''): boolean {
    const { allowedContentTypes } = this.params;
    const [mediaType = ''] = contentType.split(';', 1);
    return (
      allowedContentTypes === undefined ||
      allowedContentTypes.includes(mediaType.trim().toLowerCase())
    );
  }

  private readBody(response: IncomingMessage): void {
    const body = new BodyBuffer(this.params.maxBodyBytes);
    response.on('data', (chunk: Buffer) => {
      if (!this.settled && !body.append(chunk)) {
        this.refuse(PageFailureReason.TOO_LARGE);
      }
    });
    response.on('end', () => {
      this.succeed({
        kind: 'response',
        response: {
          url: this.params.url,
          contentType: response.headers['content-type'],
          body: body.toBuffer(),
        },
      });
    });
  }

  private readonly onAbort = (): void => {
    this.settle(() => this.reject(this.params.signal.reason));
  };

  private succeed(result: HttpExchangeResult): void {
    this.settle(() => this.resolve(result));
  }

  private refuse(reason: PageFailureReason, status?: number): void {
    this.settle(() => this.reject(new PageLoadError(reason, status)));
  }

  /** The guarded lookup reports its own failures; any other error comes from the socket. */
  private failWith(error: Error): void {
    if (error instanceof PageLoadError) {
      this.settle(() => this.reject(error));
      return;
    }
    this.refuse(
      this.handshaking
        ? PageFailureReason.TLS_FAILURE
        : PageFailureReason.CONNECTION_FAILURE,
    );
  }

  private settle(complete: () => void): void {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.params.signal.removeEventListener('abort', this.onAbort);
    this.request.destroy();
    complete();
  }
}
