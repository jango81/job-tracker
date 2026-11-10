import '@testing-library/jest-dom/vitest';
import { installMatchMedia } from './match-media';
import { server } from './msw/server';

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
