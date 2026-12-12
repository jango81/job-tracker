import '@testing-library/jest-dom/vitest';
import { installMatchMedia } from './match-media';
import { server } from './msw/server';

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
});

afterAll(() => {
  server.close();
});
