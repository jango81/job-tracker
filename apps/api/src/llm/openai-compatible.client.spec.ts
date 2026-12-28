import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import { inspect } from 'node:util';
import { gzipSync } from 'node:zlib';
import { ErrorLogSerializer } from '@/logging/error-log-serializer.js';
import { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import type { LlmClientOptions } from './interfaces/llm-client-options.interface.js';
import type { LlmJsonRequest } from './interfaces/llm-json-request.interface.js';
import { LlmClientError } from './llm-client.error.js';
import { LLM_REQUEST } from './llm.constants.js';
import { LlmResponseParser } from './llm-response.parser.js';
import { OpenAiCompatibleClient } from './openai-compatible.client.js';

/**
 * Tests run against a real `node:http` server on 127.0.0.1, not fetch mocks, so the real
 * fetch behavior (redirects, aborts, connection errors, body streaming) is what gets checked.
 */

const KEY = 'test-api-key';
const MODEL = 'test-model';
/** Time limit for tests that do not exercise the timeout. */
const DEFAULT_TIMEOUT_MS = 2_000;
/** Short time limit for the timeout tests; the server never answers in time. */
const SHORT_TIMEOUT_MS = 50;

const REQUEST: LlmJsonRequest = {
  messages: [
    { role: 'system', content: 'Return JSON.' },
    { role: 'user', content: 'Input text.' },
  ],
  maxTokens: 512,
};

/** The fixed body fields for `REQUEST` when no extra body is configured. */
const EXPECTED_BODY = {
  model: MODEL,
  messages: [
    { role: 'system', content: 'Return JSON.' },
    { role: 'user', content: 'Input text.' },
  ],
  response_format: { type: 'json_object' },
  max_tokens: 512,
};

/** A request the test server received. */
interface RecordedRequest {
  readonly method: string | undefined;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

/** Answers one request; the server has already read the whole body. */
type Responder = (response: ServerResponse, request: RecordedRequest) => void;

/** A started test server and the requests it has received. */
interface TestServer {
  readonly url: string;
  readonly requests: RecordedRequest[];
}

/** Starts local servers and closes every one of them, including open connections. */
class TestServers {
  private readonly servers: Server[] = [];

  /**
   * @param respond - Decides the answer to each request.
   * @returns The server URL and the list of requests it received.
   */
  async start(respond: Responder): Promise<TestServer> {
    const requests: RecordedRequest[] = [];
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });
      request.on('end', () => {
        const recorded: RecordedRequest = {
          method: request.method,
          path: request.url ?? '',
          headers: request.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        };
        requests.push(recorded);
        respond(response, recorded);
      });
    });
    this.servers.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('test server has no TCP port');
    }
    return { url: `http://127.0.0.1:${address.port}`, requests };
  }

  /** Closes every server started so far. A server that is already closed is skipped. */
  async closeAll(): Promise<void> {
    await Promise.all(this.servers.map((server) => this.close(server)));
    this.servers.length = 0;
  }

  /** Drops open connections first, so a stalled request cannot keep the server open. */
  private close(server: Server): Promise<void> {
    if (!server.listening) {
      return Promise.resolve();
    }
    server.closeAllConnections();
    return new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

/** Writes a JSON response with the given status. */
function reply(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(body);
}

/** A successful chat completion envelope whose first choice holds `content`. */
function envelope(content: string, finishReason = 'stop'): string {
  return JSON.stringify({
    choices: [
      {
        finish_reason: finishReason,
        message: { role: 'assistant', content },
      },
    ],
  });
}

/**
 * A valid completion whose content is a JSON object, padded to exactly `totalBytes` bytes
 * with an ignored top-level field. Without a size limit the call would succeed, so a size
 * failure can only come from the limit.
 */
function paddedEnvelope(totalBytes: number): Buffer {
  const paddingLength = totalBytes - Buffer.byteLength(shellWithPadding(''));
  if (paddingLength < 0) {
    throw new Error('the total size is smaller than the envelope');
  }
  return Buffer.from(shellWithPadding('x'.repeat(paddingLength)));
}

/** Serializes a completion envelope with a padding field of the given content. */
function shellWithPadding(padding: string): string {
  return JSON.stringify({
    padding,
    choices: [
      {
        finish_reason: 'stop',
        message: { role: 'assistant', content: '{"ok":true}' },
      },
    ],
  });
}

/** A chat completion envelope whose first choice holds `content` and whose usage is `usage`. */
function envelopeWithUsage(content: string, usage: unknown): string {
  return JSON.stringify({
    choices: [
      {
        finish_reason: 'stop',
        message: { role: 'assistant', content },
      },
    ],
    usage,
  });
}

/** Builds a configured client against the given options; overrides replace single fields. */
function buildClient(
  overrides: Partial<LlmClientOptions> = {},
): OpenAiCompatibleClient {
  return new OpenAiCompatibleClient(
    {
      apiKey: KEY,
      model: MODEL,
      timeoutMs: DEFAULT_TIMEOUT_MS,
      ...overrides,
    },
    new LlmResponseParser(),
  );
}

/** Resolves to the error a rejected promise fails with. Fails the test if it resolves. */
async function captureError(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error,
  );
}

/** Asserts that neither the error, its inspection nor its log output holds a marker. */
function expectNoMarker(error: unknown, markers: readonly string[]): void {
  const inspected = inspect(error, { depth: null, showHidden: true });
  const logged = JSON.stringify(new ErrorLogSerializer().serialize(error));
  for (const marker of markers) {
    expect(inspected).not.toContain(marker);
    expect(logged).not.toContain(marker);
  }
}

describe('OpenAiCompatibleClient', () => {
  let servers: TestServers;

  beforeEach(() => {
    servers = new TestServers();
  });

  afterEach(async () => {
    await servers.closeAll();
  });

  describe('request', () => {
    it('sends one POST to the chat completions path under the base URL', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{"title":"Acme"}'));
      });
      const client = buildClient({ baseUrl: `${server.url}/v1` });

      await client.completeJson(REQUEST, new AbortController().signal);

      expect(server.requests).toHaveLength(1);
      expect(server.requests[0]).toMatchObject({
        method: 'POST',
        path: '/v1/chat/completions',
      });
    });

    it('sends the bearer key and the JSON content and accept headers', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      const client = buildClient({ baseUrl: server.url });

      await client.completeJson(REQUEST, new AbortController().signal);

      expect(server.requests[0].headers).toMatchObject({
        authorization: `Bearer ${KEY}`,
        'content-type': 'application/json',
        accept: 'application/json',
      });
    });

    it('sends the fixed body built from the request, with JSON output and the token limit', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      const client = buildClient({ baseUrl: server.url });

      await client.completeJson(REQUEST, new AbortController().signal);

      expect(JSON.parse(server.requests[0].body)).toEqual(EXPECTED_BODY);
    });

    it('sends the extra body parameters alongside the fixed fields', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      const client = buildClient({
        baseUrl: server.url,
        extraBody: { thinking: { type: 'disabled' } },
      });

      await client.completeJson(REQUEST, new AbortController().signal);

      expect(JSON.parse(server.requests[0].body)).toEqual({
        ...EXPECTED_BODY,
        thinking: { type: 'disabled' },
      });
    });

    it.each<[string, unknown, unknown]>([
      ['model', 'evil-model', MODEL],
      ['messages', [], EXPECTED_BODY.messages],
      ['response_format', { type: 'text' }, { type: 'json_object' }],
      ['max_tokens', 1, 512],
    ])(
      'keeps the fixed field %s when the extra body tries to set it',
      async (field, value, expected) => {
        const server = await servers.start((response) => {
          reply(response, 200, envelope('{}'));
        });
        const client = buildClient({
          baseUrl: server.url,
          extraBody: { [field]: value },
        });

        await client.completeJson(REQUEST, new AbortController().signal);

        expect(JSON.parse(server.requests[0].body)).toMatchObject({
          [field]: expected,
        });
      },
    );
  });

  describe('response', () => {
    it('returns the parsed JSON object the model wrote', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{"title":"Acme"}'));
      });
      const client = buildClient({ baseUrl: server.url });

      const result = await client.completeJson(
        REQUEST,
        new AbortController().signal,
      );

      expect(result.content).toEqual({ title: 'Acme' });
    });

    it.each([
      ['a non-JSON envelope', 'not json'],
      ['an envelope that is an array', '[]'],
      ['an envelope that is a string', '"text"'],
      ['an envelope without choices', '{}'],
      ['an empty choices array', '{"choices":[]}'],
      ['choices that is not an array', '{"choices":"x"}'],
      ['a choice that is null', '{"choices":[null]}'],
      ['a choice without a message', '{"choices":[{}]}'],
      ['a message without content', '{"choices":[{"message":{}}]}'],
      [
        'content that is not a string',
        '{"choices":[{"message":{"content":1}}]}',
      ],
      ['null content', '{"choices":[{"message":{"content":null}}]}'],
      ['empty content', envelope('')],
      ['whitespace-only content', envelope('   \n ')],
      ['content that is not JSON', envelope('not json')],
      [
        'a truncated answer whose content still parses',
        envelope('{"title":"Acme"}', 'length'),
      ],
      ['content that is JSON null', envelope('null')],
      ['content that is a JSON number', envelope('42')],
      ['content that is a JSON string', envelope('"text"')],
      ['content that is a JSON boolean', envelope('true')],
      ['content that is a JSON array', envelope('[1]')],
    ])('reports %s as invalid-response', async (_case, body) => {
      const server = await servers.start((response) => {
        reply(response, 200, body);
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toBeInstanceOf(LlmClientError);
      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
      });
    });

    it('returns the token usage the provider reported', async () => {
      const server = await servers.start((response) => {
        reply(
          response,
          200,
          envelopeWithUsage('{"title":"Acme"}', {
            prompt_tokens: 120,
            completion_tokens: 30,
          }),
        );
      });
      const client = buildClient({ baseUrl: server.url });

      const result = await client.completeJson(
        REQUEST,
        new AbortController().signal,
      );

      expect(result.usage).toEqual({ inputTokens: 120, outputTokens: 30 });
    });

    it.each([
      ['no usage object', undefined],
      ['a usage that is not an object', 'many'],
      ['a missing prompt count', { completion_tokens: 3 }],
      [
        'a count that is a string',
        { prompt_tokens: '1', completion_tokens: 2 },
      ],
      ['a negative count', { prompt_tokens: -1, completion_tokens: 2 }],
      ['a fractional count', { prompt_tokens: 1.5, completion_tokens: 2 }],
    ])(
      'reports usage as null when the provider sent %s',
      async (_case, usage) => {
        const server = await servers.start((response) => {
          reply(response, 200, envelopeWithUsage('{"title":"Acme"}', usage));
        });
        const client = buildClient({ baseUrl: server.url });

        const result = await client.completeJson(
          REQUEST,
          new AbortController().signal,
        );

        expect(result.content).toEqual({ title: 'Acme' });
        expect(result.usage).toBeNull();
      },
    );

    it('keeps the usage on an invalid-response error so the spent tokens can be logged', async () => {
      const server = await servers.start((response) => {
        reply(
          response,
          200,
          envelopeWithUsage('not json', {
            prompt_tokens: 10,
            completion_tokens: 4,
          }),
        );
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
        usage: { inputTokens: 10, outputTokens: 4 },
      });
    });

    it('reports no usage on an invalid-response error when the envelope had none', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('not json'));
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
        usage: null,
      });
    });
  });

  describe('body reading', () => {
    it('accepts a valid completion of exactly the size limit', async () => {
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(paddedEnvelope(LLM_REQUEST.MAX_RESPONSE_BYTES));
      });
      const client = buildClient({ baseUrl: server.url });

      const result = await client.completeJson(
        REQUEST,
        new AbortController().signal,
      );

      expect(result.content).toEqual({ ok: true });
    });

    it('reports a valid completion one byte over the size limit as invalid-response', async () => {
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(paddedEnvelope(LLM_REQUEST.MAX_RESPONSE_BYTES + 1));
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
      });
    });

    it('counts the decompressed size, so a small gzip completion that expands past the limit is invalid-response', async () => {
      const compressed = gzipSync(
        paddedEnvelope(LLM_REQUEST.MAX_RESPONSE_BYTES + 1),
      );
      // Premise of the test: the body is small on the wire, and only its decoded size is over the limit.
      expect(compressed.byteLength).toBeLessThan(
        LLM_REQUEST.MAX_RESPONSE_BYTES,
      );
      const server = await servers.start((response) => {
        response.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Encoding': 'gzip',
        });
        response.end(compressed);
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
      });
    });

    it('keeps a multi-byte character whose bytes arrive in two chunks', async () => {
      const body = Buffer.from(envelope('{"currency":"€"}'));
      // Split after the first of the three UTF-8 bytes of the euro sign.
      const splitAt = body.indexOf(Buffer.from('€')) + 1;
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        // The second write starts only once the first one has been flushed. The split is
        // best effort: TCP may still merge the chunks, and the assertion holds either way.
        response.write(body.subarray(0, splitAt), () => {
          response.end(body.subarray(splitAt));
        });
      });
      const client = buildClient({ baseUrl: server.url });

      const result = await client.completeJson(
        REQUEST,
        new AbortController().signal,
      );

      expect(result.content).toEqual({ currency: '€' });
    });

    it('reports a response without a body as invalid-response', async () => {
      const server = await servers.start((response) => {
        response.writeHead(204);
        response.end();
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.INVALID_RESPONSE,
      });
    });

    it('reports a connection dropped while the body is read as network', async () => {
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        // Drop the socket after the first part of the body has been flushed.
        response.write('{"choices":', () => {
          response.destroy();
        });
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({ reason: LlmClientErrorReason.NETWORK });
    });
  });

  describe('provider failures', () => {
    it.each([401, 429, 500])(
      'reports an HTTP %i answer as http-status with that status',
      async (status) => {
        const server = await servers.start((response) => {
          reply(response, status, '{"error":"rejected"}');
        });
        const client = buildClient({ baseUrl: server.url });

        const error = await captureError(
          client.completeJson(REQUEST, new AbortController().signal),
        );

        expect(error).toBeInstanceOf(LlmClientError);
        expect(error).toMatchObject({
          reason: LlmClientErrorReason.HTTP_STATUS,
          status,
        });
      },
    );

    it('refuses a redirect and sends nothing to the redirect target', async () => {
      const target = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      const source = await servers.start((response) => {
        response.writeHead(302, { Location: `${target.url}/chat/completions` });
        response.end();
      });
      const client = buildClient({ baseUrl: source.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({ reason: LlmClientErrorReason.NETWORK });
      expect(target.requests).toHaveLength(0);
    });

    it('reports a refused connection as network with its machine code', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      await servers.closeAll();
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({
        reason: LlmClientErrorReason.NETWORK,
        code: 'ECONNREFUSED',
      });
    });

    it('reports a server that does not answer in time as timeout', async () => {
      const server = await servers.start(() => {
        // Never answers, so the time limit must end the attempt.
      });
      const client = buildClient({
        baseUrl: server.url,
        timeoutMs: SHORT_TIMEOUT_MS,
      });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({ reason: LlmClientErrorReason.TIMEOUT });
    });

    it('reports a body that stalls after the headers as timeout', async () => {
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.write('{"choices":');
        // The body is never completed, so reading it must hit the time limit.
      });
      const client = buildClient({
        baseUrl: server.url,
        timeoutMs: SHORT_TIMEOUT_MS,
      });

      const error = await captureError(
        client.completeJson(REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({ reason: LlmClientErrorReason.TIMEOUT });
    });
  });

  describe('cancellation', () => {
    it('rethrows the caller reason unchanged when the caller cancels in flight', async () => {
      const controller = new AbortController();
      const reason = new Error('caller gave up');
      const server = await servers.start(() => {
        // Cancel once the request has reached the server, so the call is in flight.
        controller.abort(reason);
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, controller.signal),
      );

      expect(error).toBe(reason);
    });

    it('rethrows the same caller reason when the caller cancels after part of the body arrived', async () => {
      const controller = new AbortController();
      const reason = new Error('caller gave up mid-body');
      const server = await servers.start((response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        // The body is never completed. The caller cancels once this first part is flushed.
        // The client may still be waiting for the headers at that moment, or already reading
        // the body. Both orders return the same reason, because throwFailure checks the
        // caller's signal before any other classification. The test therefore holds without
        // a fixed sleep.
        response.write('{"choices":', () => {
          controller.abort(reason);
        });
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, controller.signal),
      );

      expect(error).toBe(reason);
    });

    it('sends no request when the caller signal is already aborted', async () => {
      const controller = new AbortController();
      const reason = new Error('already gone');
      controller.abort(reason);
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      const client = buildClient({ baseUrl: server.url });

      const error = await captureError(
        client.completeJson(REQUEST, controller.signal),
      );

      expect(error).toBe(reason);
      expect(server.requests).toHaveLength(0);
    });
  });

  describe('configuration', () => {
    it.each([
      ['the key', { apiKey: undefined }],
      ['the base URL', { baseUrl: undefined }],
      ['the model', { model: undefined }],
    ])(
      'is not configured without %s and sends no request',
      async (_case, overrides) => {
        const server = await servers.start((response) => {
          reply(response, 200, envelope('{}'));
        });
        const client = buildClient({ baseUrl: server.url, ...overrides });

        const error = await captureError(
          client.completeJson(REQUEST, new AbortController().signal),
        );

        expect(client.isConfigured).toBe(false);
        expect(error).toMatchObject({
          reason: LlmClientErrorReason.NOT_CONFIGURED,
        });
        expect(server.requests).toHaveLength(0);
      },
    );

    it('is configured when the key, base URL and model are all set', () => {
      const client = buildClient({ baseUrl: 'https://llm.example.test/v1' });

      expect(client.isConfigured).toBe(true);
    });
  });

  describe('model', () => {
    it('exposes the configured model name', () => {
      const client = buildClient({ baseUrl: 'https://llm.example.test/v1' });

      expect(client.model).toBe(MODEL);
    });

    it('exposes no model name when the client is not configured', () => {
      const client = buildClient({ apiKey: undefined });

      expect(client.model).toBeNull();
    });
  });

  describe('failure errors never expose secrets', () => {
    const KEY_MARKER = 'key-marker-7f3a9c';
    const REQUEST_MARKER = 'request-marker-2b8e1d';
    const RESPONSE_MARKER = 'response-marker-5d4c0a';
    const MARKERS = [KEY_MARKER, REQUEST_MARKER, RESPONSE_MARKER];
    const SECRET_REQUEST: LlmJsonRequest = {
      messages: [{ role: 'user', content: REQUEST_MARKER }],
      maxTokens: 64,
    };

    it.each<[string, Responder, number]>([
      [
        'an HTTP status failure',
        (response) => {
          reply(response, 500, `{"error":"${RESPONSE_MARKER}"}`);
        },
        DEFAULT_TIMEOUT_MS,
      ],
      [
        'a non-JSON envelope',
        (response) => {
          reply(response, 200, RESPONSE_MARKER);
        },
        DEFAULT_TIMEOUT_MS,
      ],
      [
        'content that is not JSON',
        (response) => {
          reply(response, 200, envelope(`${RESPONSE_MARKER} not json`));
        },
        DEFAULT_TIMEOUT_MS,
      ],
      [
        'a stalled body',
        (response) => {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.write(`{"choices":"${RESPONSE_MARKER}`);
        },
        SHORT_TIMEOUT_MS,
      ],
    ])(
      'keeps the key, request text and response body out of %s',
      async (_case, respond, timeoutMs) => {
        const server = await servers.start(respond);
        const client = buildClient({
          baseUrl: server.url,
          apiKey: KEY_MARKER,
          timeoutMs,
        });

        const error = await captureError(
          client.completeJson(SECRET_REQUEST, new AbortController().signal),
        );

        expect(error).toBeInstanceOf(LlmClientError);
        expectNoMarker(error, MARKERS);
      },
    );

    it('keeps the key, request text and base URL out of a network failure', async () => {
      const server = await servers.start((response) => {
        reply(response, 200, envelope('{}'));
      });
      await servers.closeAll();
      const client = buildClient({ baseUrl: server.url, apiKey: KEY_MARKER });

      const error = await captureError(
        client.completeJson(SECRET_REQUEST, new AbortController().signal),
      );

      expect(error).toMatchObject({ reason: LlmClientErrorReason.NETWORK });
      expectNoMarker(error, [...MARKERS, server.url]);
    });
  });
});
