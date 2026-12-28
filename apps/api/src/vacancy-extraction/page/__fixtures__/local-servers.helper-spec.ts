import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import {
  createServer as createTcpServer,
  type AddressInfo,
  type Server,
  type Socket,
} from 'node:net';
import { LOOPBACK } from './loopback-as-public.policy.helper-spec.js';

// The name ends in `-spec.ts`: the build leaves it out, and Vitest does not run it.

/** Starts servers on loopback for one test and closes them after it. */
export class LocalServers {
  /** Accepted connections of all servers, in order. */
  readonly sockets: Socket[] = [];
  private readonly servers: Server[] = [];

  /** Starts an HTTP server and returns its port. */
  serve(listener: RequestListener): Promise<number> {
    return this.start(createServer(listener));
  }

  /** Answers every connection with raw bytes, for responses `node:http` cannot send. */
  serveRaw(answer: (socket: Socket) => void): Promise<number> {
    return this.start(
      createTcpServer((socket) => socket.once('data', () => answer(socket))),
    );
  }

  /** Starts any server on a free port and returns the port. */
  async start(server: Server): Promise<number> {
    server.on('connection', (socket: Socket) => {
      this.sockets.push(socket);
      socket.on('error', () => undefined);
    });
    server.listen(0, LOOPBACK);
    await once(server, 'listening');
    this.servers.push(server);
    return (server.address() as AddressInfo).port;
  }

  /** Drops the connections and closes every server. */
  async closeAll(): Promise<void> {
    this.sockets.forEach((socket) => socket.destroy());
    await Promise.all(
      this.servers.splice(0).map(async (server) => {
        server.close();
        await once(server, 'close');
      }),
    );
  }
}
