import { EventEmitter } from 'node:events';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ClientDisconnectedError } from './client-disconnected.error.js';
import { ClientDisconnectSignal } from './client-disconnect-signal.js';

/** A response double that can be closed, destroyed and marked as finished. */
class FakeResponse extends EventEmitter {
  writableFinished = false;
  destroyed = false;
}

describe('ClientDisconnectSignal', () => {
  it('aborts with ClientDisconnectedError when the response closes before it was finished', () => {
    const response = new FakeResponse();
    const disconnect = new ClientDisconnectSignal(response);

    response.emit('close');

    expect(disconnect.signal.aborted).toBe(true);
    expect(disconnect.signal.reason).toBeInstanceOf(ClientDisconnectedError);
  });

  it('stays active when the response closes after it was fully sent', () => {
    const response = new FakeResponse();
    const disconnect = new ClientDisconnectSignal(response);

    response.writableFinished = true;
    response.emit('close');

    expect(disconnect.signal.aborted).toBe(false);
  });

  it('aborts at once when the connection was already destroyed before the signal was created', () => {
    const response = new FakeResponse();
    response.destroyed = true;

    const disconnect = new ClientDisconnectSignal(response);

    expect(disconnect.signal.aborted).toBe(true);
    expect(disconnect.signal.reason).toBeInstanceOf(ClientDisconnectedError);
  });

  it('stays active when the response was destroyed after it was fully sent', () => {
    const response = new FakeResponse();
    response.writableFinished = true;
    response.destroyed = true;

    const disconnect = new ClientDisconnectSignal(response);

    expect(disconnect.signal.aborted).toBe(false);
  });
});

describe('ClientDisconnectSignal with a real HTTP server', () => {
  let server: Server;
  let port: number;

  beforeEach(async () => {
    server = createServer();
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('is aborted when the client left before the handler created the signal', async () => {
    const observed = new Promise<boolean>((resolve) => {
      server.on('request', (req, res) => {
        // The guards run here; the client leaves while they do.
        const onSocketClosed = (): void => {
          resolve(new ClientDisconnectSignal(res).signal.aborted);
        };
        req.socket.once('close', onSocketClosed);
      });
    });
    const arrived = new Promise<void>((resolve) => {
      server.once('request', () => resolve());
    });
    const client = request({ host: '127.0.0.1', port, path: '/' });
    client.on('error', () => undefined);
    client.end();

    await arrived;
    client.destroy();

    await expect(observed).resolves.toBe(true);
  });

  it('is not aborted when the response was completed normally', async () => {
    const observed = new Promise<boolean>((resolve) => {
      server.on('request', (req, res) => {
        const disconnect = new ClientDisconnectSignal(res);
        res.end('ok', () => resolve(disconnect.signal.aborted));
      });
    });

    const response = await fetch(`http://127.0.0.1:${port}/`);

    expect(response.status).toBe(200);
    await expect(observed).resolves.toBe(false);
  });
});
