import '@testing-library/jest-dom/vitest';
import { installMatchMedia } from './match-media';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { server } from './msw/server';
import { endTokenSession } from '../src/shared/api/token-store';

// The app root listens for session changes of other tabs. Every test gets the in-memory channel,
// so no test opens a real channel that could reach another test file in the same worker.
globalThis.BroadcastChannel =
  FakeBroadcastChannel as unknown as typeof BroadcastChannel;

// The app's axios client uses the fetch adapter. A browser resolves a relative URL such as
// `/api/v1/auth/me` against the page; Node's `Request` (which jsdom does not replace) rejects it.
// Set at module load, before any test file imports axios, which keeps a reference to `Request`.
const NodeRequest = globalThis.Request;
globalThis.Request = class PageRelativeRequest extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      typeof input === 'string' ? new URL(input, location.href) : input,
      init,
    );
  }
};

beforeAll(() => {
  // A request without a handler fails the test instead of reaching the network.
  server.listen({ onUnhandledRequest: 'error' });
});

beforeAll(() => {
  // jsdom lacks these browser APIs; Radix floating layers call them.
  globalThis.ResizeObserver ??= class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  // jsdom has no matchMedia; the default is a light system preference.
  installMatchMedia();
});

afterEach(() => {
  server.resetHandlers();
  FakeBroadcastChannel.reset();
  // The token store is module state: the token, the session subject, the epoch and the logout gate
  // must not carry over from one test to the next.
  endTokenSession();
});

afterAll(() => {
  server.close();
});
