import { describe, expect, it, vi } from 'vitest';
import { logger } from './logger';

describe('logger', () => {
  it('forwards the message and context to console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    logger.error('API response does not match its contract', {
      endpoint: 'GET /board',
    });

    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith(
      'API response does not match its contract',
      {
        endpoint: 'GET /board',
      },
    );
  });

  it('does not throw when console.error throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {
      throw new Error('console is broken');
    });

    expect(() => logger.error('something failed', {})).not.toThrow();
  });
});
