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

  it('forwards warnings to console.warn, not to console.error', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    logger.warn('auth validation pointer not mapped', {
      mode: 'sign-in',
      unmatchedCount: 1,
    });

    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('auth validation pointer not mapped', {
      mode: 'sign-in',
      unmatchedCount: 1,
    });
    expect(error).not.toHaveBeenCalled();
  });

  it('does not throw when console.error throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {
      throw new Error('console is broken');
    });

    expect(() => logger.error('something failed', {})).not.toThrow();
  });
});
