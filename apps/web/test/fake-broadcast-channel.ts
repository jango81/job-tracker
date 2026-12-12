/**
 * A stand-in for `BroadcastChannel`: one in-memory bus per channel name, shared by "tabs". As in a
 * browser, a message goes to every other open instance with the same name, never back to the
 * instance that posted it, and arrives later (on a microtask), as a structured clone.
 *
 * A test plays another tab by creating its own instance and posting from it.
 */
export class FakeBroadcastChannel {
  private static readonly open = new Set<FakeBroadcastChannel>();

  readonly name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  private closed = false;

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.open.add(this);
  }

  postMessage(data: unknown): void {
    if (this.closed) {
      throw new DOMException('BroadcastChannel is closed', 'InvalidStateError');
    }
    const copy: unknown = structuredClone(data);
    for (const other of FakeBroadcastChannel.open) {
      if (other !== this && other.name === this.name) {
        queueMicrotask(() => {
          if (!other.closed) {
            other.onmessage?.(new MessageEvent('message', { data: copy }));
          }
        });
      }
    }
  }

  close(): void {
    this.closed = true;
    FakeBroadcastChannel.open.delete(this);
  }

  /** How many instances with this name are open; a test checks that nothing leaks. */
  static openCount(name: string): number {
    return [...FakeBroadcastChannel.open].filter(
      (channel) => channel.name === name,
    ).length;
  }

  /** Closes every instance, so no channel outlives its test. */
  static reset(): void {
    for (const channel of [...FakeBroadcastChannel.open]) {
      channel.close();
    }
  }
}

/** Resolves after every message posted so far has been delivered. */
export function flushChannelMessages(): Promise<void> {
  return new Promise((resolve) => {
    queueMicrotask(resolve);
  });
}
