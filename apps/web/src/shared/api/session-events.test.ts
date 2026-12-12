import { describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import { notifySessionExpired, onSessionExpired } from './session-events';

describe('session events', () => {
  it('calls a subscribed listener when the session expires', () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    notifySessionExpired();

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('does not call a listener after it unsubscribed', () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);
    unsubscribe();

    notifySessionExpired();

    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps notifying the other listeners when one of them unsubscribed', () => {
    const removed = vi.fn();
    const kept = vi.fn();
    const unsubscribeRemoved = onSessionExpired(removed);
    const unsubscribeKept = onSessionExpired(kept);
    unsubscribeRemoved();

    notifySessionExpired();

    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
    unsubscribeKept();
  });

  it('keeps notifying the other listeners when one of them throws, and logs only the error name', () => {
    const errorLog = vi.spyOn(logger, 'error');
    const thrower = vi.fn(() => {
      throw new Error('listener secret');
    });
    const kept = vi.fn();
    const unsubscribeThrower = onSessionExpired(thrower);
    const unsubscribeKept = onSessionExpired(kept);

    expect(() => {
      notifySessionExpired();
    }).not.toThrow();

    expect(kept).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('session expiry listener failed', {
      errorName: 'Error',
    });
    unsubscribeThrower();
    unsubscribeKept();
  });
});
