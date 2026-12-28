import { EventEmitter } from 'node:events';
import { ClientDisconnectedError } from './client-disconnected.error.js';
import { ClientDisconnectSignal } from './client-disconnect-signal.js';

/** A response double that can be closed and marked as finished. */
class FakeResponse extends EventEmitter {
  writableFinished = false;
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
});
