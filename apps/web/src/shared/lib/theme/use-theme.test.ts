import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { installMatchMedia } from '../../../../test/match-media';
import { THEME_STORAGE_KEY } from './theme';
import { useTheme } from './use-theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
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
