import { ClientDisconnectedError } from './client-disconnected.error.js';

/** The part of an HTTP response that reports when the connection ends. */
export interface ClosableResponse {
  /** `true` once the response was fully sent. */
  readonly writableFinished: boolean;

  /** `true` once the connection was destroyed, possibly before this object was created. */
  readonly destroyed: boolean;

  /** Registers a listener for the connection or response closing. */
  once(event: 'close', listener: () => void): unknown;
}

/**
 * Aborts a signal when the client disconnects before the response is complete, so the
 * work of the request (page reads, model calls) can stop. Create one per request; it
 * holds no resources after the response ends.
 */
export class ClientDisconnectSignal {
  private readonly controller = new AbortController();

  /**
   * @param response - The response of the request whose client may leave.
   */
  constructor(response: ClosableResponse) {
    // The client may have left while the guards ran, before this listener existed. The close
    // event is not repeated then, so the state is checked here.
    if (!response.writableFinished && response.destroyed) {
      this.controller.abort(new ClientDisconnectedError());
      return;
    }
    response.once('close', () => {
      if (!response.writableFinished) {
        this.controller.abort(new ClientDisconnectedError());
      }
    });
  }

  /** Aborted with `ClientDisconnectedError` when the client leaves early. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }
}
