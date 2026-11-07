import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { Writable } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import { Logger, PinoLogger } from 'nestjs-pino';
import { pinoHttp as createPinoHttp } from 'pino-http';
import { QueryFailedError } from 'typeorm';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { buildLoggerParams, serializeRequest } from './logging.module.js';

const REQUEST_ID = 'req-1';

describe('serializeRequest', () => {
  it('logs the path without the query string', () => {
    const serialized = serializeRequest({
      id: REQUEST_ID,
      method: 'GET',
      url: '/api/v1/applications?email=jane@example.com&token=secret',
    });

    expect(serialized).toEqual({
      id: REQUEST_ID,
      method: 'GET',
      path: '/api/v1/applications',
    });
  });

  it('keeps a URL without a query string unchanged', () => {
    const serialized = serializeRequest({
      id: REQUEST_ID,
      method: 'POST',
      url: '/api/v1/applications',
    });

    expect(serialized.path).toBe('/api/v1/applications');
  });
});

describe('error logging through the app logger', () => {
  it('writes a QueryFailedError without its SQL, parameters and message', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const config = new ConfigService<EnvironmentVariables, true>({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
    });
    const { pinoHttp } = buildLoggerParams(config);
    if (
      typeof pinoHttp !== 'object' ||
      Array.isArray(pinoHttp) ||
      !('level' in pinoHttp)
    ) {
      throw new Error('unexpected pino-http options');
    }
    const logger = new Logger(
      new PinoLogger({
        pinoHttp: [{ ...pinoHttp, transport: undefined }, destination],
      }),
      {},
    );
    const driverError = Object.assign(
      new Error('value too long: jane@example.com'),
      {
        code: '22001',
      },
    );
    const error = new QueryFailedError(
      'INSERT INTO users (email) VALUES ($1)',
      ['jane@example.com'],
      driverError,
    );

    logger.error({ msg: 'request failed', err: error, status: 500 });

    const line = lines.join('');
    expect(line).toContain('"code":"22001"');
    expect(line).not.toContain('INSERT');
    expect(line).not.toContain('jane@example.com');
    expect(line).not.toContain('value too long');
  });
});

/** Starts the server on a free port and returns the port. */
async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (typeof address !== 'object' || address === null) {
    throw new Error('server has no port');
  }
  return address.port;
}

describe('error keys with a real pino-http instance', () => {
  const SQL = 'INSERT INTO users (email) VALUES ($1)';
  const EMAIL = 'jane@example.com';

  /** Builds a pino-http middleware that writes to `lines`, and a database error. */
  function setup(): {
    lines: string[];
    http: (req: IncomingMessage, res: ServerResponse) => void;
    error: QueryFailedError;
  } {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const config = new ConfigService<EnvironmentVariables, true>({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
    });
    const { pinoHttp: options } = buildLoggerParams(config);
    if (
      typeof options !== 'object' ||
      Array.isArray(options) ||
      !('level' in options)
    ) {
      throw new Error('unexpected pino-http options');
    }
    const driverError = Object.assign(new Error('value too long: ' + EMAIL), {
      code: '22001',
    });
    return {
      lines,
      http: createPinoHttp({ ...options, transport: undefined }, destination),
      error: new QueryFailedError(SQL, [EMAIL], driverError),
    };
  }

  it('sanitizes a QueryFailedError logged under the err key of the request logger', async () => {
    const { lines, http, error } = setup();
    const server = createServer((req, res) => {
      http(req, res);
      req.log.error({ err: error }, 'request failed');
      res.end();
    });
    await fetch(`http://127.0.0.1:${await listen(server)}/`);
    server.close();

    const text = lines.join('');
    expect(text).toContain('"code":"22001"');
    expect(text).not.toContain('INSERT');
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain('value too long');
  });

  it('leaks no message, SQL or parameters through the httpError key', async () => {
    const { lines, http, error } = setup();
    const server = createServer((req, res) => {
      http(req, res);
      Object.assign(res, { err: error });
      res.statusCode = 500;
      res.end();
    });
    await fetch(`http://127.0.0.1:${await listen(server)}/`);
    server.close();

    const text = lines.join('');
    expect(text).toContain('"httpError"');
    expect(text).not.toContain('INSERT');
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain('value too long');
  });
});
