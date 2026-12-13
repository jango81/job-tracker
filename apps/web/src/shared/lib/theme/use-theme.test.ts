import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '../../../../test/match-media';
import { THEME_STORAGE_KEY } from './theme';
import { useTheme } from './use-theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTheme', () => {
  it('starts with the system preference when nothing is stored', () => {
    installMatchMedia(true);

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('dark');
  });

  it('starts with the stored choice over the system preference', () => {
    installMatchMedia(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('light');
  });

  it('follows a system change while nothing is stored', () => {
    const media = installMatchMedia(false);
    const { result } = renderHook(() => useTheme());

    act(() => media.setDark(true));

    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('ignores a system change once the user has chosen', () => {
    const media = installMatchMedia(false);
    const { result } = renderHook(() => useTheme());
    act(() => result.current.toggleTheme());

    act(() => media.setDark(false));
    act(() => media.setDark(true));

    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('stores the opposite of the effective theme and applies it when toggled', () => {
    installMatchMedia(true);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('updates every mounted consumer when one toggles', () => {
    installMatchMedia(false);
    const first = renderHook(() => useTheme());
    const second = renderHook(() => useTheme());

    act(() => first.result.current.toggleTheme());

    expect(second.result.current.theme).toBe('dark');
  });
});

describe('useTheme choice', () => {
  it('reports system as the choice while nothing is stored', () => {
    installMatchMedia(false);

    const { result } = renderHook(() => useTheme());

    expect(result.current.choice).toBe('system');
  });

  it('reports the stored theme as the choice', () => {
    installMatchMedia(false);
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    const { result } = renderHook(() => useTheme());

    expect(result.current.choice).toBe('dark');
    expect(result.current.theme).toBe('dark');
  });

  it('setChoice stores a theme and applies it at once', () => {
    installMatchMedia(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setChoice('dark'));

    expect(result.current.choice).toBe('dark');
    expect(result.current.theme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('setChoice system removes the stored value and follows the system preference again', () => {
    const media = installMatchMedia(false);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setChoice('system'));

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(result.current.choice).toBe('system');
    expect(result.current.theme).toBe('light');

    act(() => media.setDark(true));

    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps every mounted consumer in sync when the choice changes', () => {
    installMatchMedia(false);
    const first = renderHook(() => useTheme());
    const second = renderHook(() => useTheme());

    act(() => first.result.current.setChoice('dark'));

    expect(second.result.current.choice).toBe('dark');
    expect(second.result.current.theme).toBe('dark');
  });

  it('does not throw when storage refuses the write', () => {
    installMatchMedia(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTheme());

    expect(() => act(() => result.current.setChoice('dark'))).not.toThrow();
  });

  it('does not throw when storage refuses the removal of the choice', () => {
    installMatchMedia(false);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTheme());

    expect(() => act(() => result.current.setChoice('system'))).not.toThrow();
    expect(result.current.choice).toBe('system');
  });
});
