import { serializeRequest } from './logging.module.js';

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
