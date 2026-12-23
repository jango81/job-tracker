import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildStatusChange } from '../../../../test/msw/handlers/application';
import { getAppliedDate } from './applied-date';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('getAppliedDate', () => {
  it('shows the date of an application created in Applied', () => {
    const items = [
      buildStatusChange({
        fromStatus: null,
        toStatus: 'applied',
        changedAt: '2026-10-21T09:00:00.000Z',
      }),
    ];

    expect(getAppliedDate(items, false)).toEqual({
      kind: 'date',
      label: 'Oct 21',
    });
  });

  it('shows the date of the move into Applied, when it was created in Wishlist', () => {
    const items = [
      buildStatusChange({
        fromStatus: null,
        toStatus: 'wishlist',
        changedAt: '2026-10-19T09:00:00.000Z',
      }),
      buildStatusChange({
        fromStatus: 'wishlist',
        toStatus: 'applied',
        changedAt: '2026-10-21T09:00:00.000Z',
      }),
    ];

    expect(getAppliedDate(items, false)).toEqual({
      kind: 'date',
      label: 'Oct 21',
    });
  });

  it('keeps the first entry into Applied when the application returns to it', () => {
    const items = [
      buildStatusChange({
        fromStatus: null,
        toStatus: 'applied',
        changedAt: '2026-10-21T09:00:00.000Z',
      }),
      buildStatusChange({
        fromStatus: 'applied',
        toStatus: 'screening',
        changedAt: '2026-10-25T09:00:00.000Z',
      }),
      buildStatusChange({
        fromStatus: 'screening',
        toStatus: 'applied',
        changedAt: '2026-11-02T09:00:00.000Z',
      }),
    ];

    expect(getAppliedDate(items, false)).toEqual({
      kind: 'date',
      label: 'Oct 21',
    });
  });

  it('shows none when the application never entered Applied', () => {
    const items = [
      buildStatusChange({
        fromStatus: null,
        toStatus: 'wishlist',
        changedAt: '2026-10-19T09:00:00.000Z',
      }),
    ];

    expect(getAppliedDate(items, false)).toEqual({ kind: 'none' });
  });

  it('shows loading while the history has not arrived', () => {
    expect(getAppliedDate(undefined, false)).toEqual({ kind: 'loading' });
  });

  it('shows unavailable when the history failed to load', () => {
    expect(getAppliedDate(undefined, true)).toEqual({ kind: 'unavailable' });
  });

  it('keeps the cached date when a later refetch of the history fails', () => {
    const items = [
      buildStatusChange({
        fromStatus: null,
        toStatus: 'applied',
        changedAt: '2026-10-21T09:00:00.000Z',
      }),
    ];

    expect(getAppliedDate(items, true)).toEqual({
      kind: 'date',
      label: 'Oct 21',
    });
  });

  it.each([
    {
      zone: 'Asia/Kolkata',
      changedAt: '2026-10-20T19:30:00.000Z',
      label: 'Oct 21',
    },
    {
      zone: 'America/New_York',
      changedAt: '2026-10-20T19:30:00.000Z',
      label: 'Oct 20',
    },
  ])('uses the local calendar day in $zone', ({ zone, changedAt, label }) => {
    vi.stubEnv('TZ', zone);
    const items = [buildStatusChange({ toStatus: 'applied', changedAt })];

    expect(getAppliedDate(items, false)).toEqual({ kind: 'date', label });
  });
});
