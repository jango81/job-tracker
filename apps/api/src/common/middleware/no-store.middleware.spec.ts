import { NoStoreMiddleware } from './no-store.middleware.js';

describe('NoStoreMiddleware', () => {
  it('sets Cache-Control to no-store and passes the request on', () => {
    const setHeader = vi.fn();
    const next = vi.fn<(error?: unknown) => void>();

    new NoStoreMiddleware().handle(undefined, { setHeader }, next);

    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(next).toHaveBeenCalledWith();
  });
});
