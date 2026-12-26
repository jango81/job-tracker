import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRolledBackCards } from './use-rolled-back-cards';

function renderCards() {
  const { result, unmount } = renderHook(() => useRolledBackCards());
  return {
    marked: () => [...result.current.ids],
    show: (id: string) => act(() => result.current.show(id)),
    clear: (id: string) => act(() => result.current.clear(id)),
    wait: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
    unmount,
  };
}

describe('useRolledBackCards', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks a card for 2 seconds', () => {
    const { marked, show, wait } = renderCards();

    show('acme');
    wait(1999);
    expect(marked()).toEqual(['acme']);
    wait(1);

    expect(marked()).toEqual([]);
  });

  it('times each card on its own', () => {
    const { marked, show, wait } = renderCards();
    show('acme');
    wait(1000);
    show('lumo');

    wait(1000);

    expect(marked()).toEqual(['lumo']);
  });

  it('starts the time again when the card is marked again', () => {
    const { marked, show, wait } = renderCards();
    show('acme');
    wait(1500);
    show('acme');

    wait(1999);

    expect(marked()).toEqual(['acme']);
  });

  it('removes a mark at once, and its old timer does not end a later one', () => {
    const { marked, show, clear, wait } = renderCards();
    show('acme');
    wait(1500);

    clear('acme');
    expect(marked()).toEqual([]);
    show('acme');
    wait(1000);

    expect(marked()).toEqual(['acme']);
  });

  it('leaves no timer after it unmounts', () => {
    const { show, unmount } = renderCards();
    show('acme');

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
