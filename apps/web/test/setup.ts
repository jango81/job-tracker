import '@testing-library/jest-dom/vitest';
import { server } from './msw/server';

beforeAll(() => {
  // A request without a handler fails the test instead of reaching the network.
  server.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
