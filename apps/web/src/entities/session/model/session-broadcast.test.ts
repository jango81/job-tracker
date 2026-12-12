import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import {
  FakeBroadcastChannel,
  flushChannelMessages,
} from '../../../../test/fake-broadcast-channel';
import {
  decideSessionChange,
  publishSessionChange,
  SESSION_CHANNEL_NAME,
  subscribeToSessionChanges,
  type LocalSession,
  type SessionChange,
  type SessionChangeAction,
} from './session-broadcast';

const USER_X = '6f1c2d0e-3b1a-4c55-9a39-0d3f7f1e8a10';
const USER_Y = '2d8e5b7a-9c41-4f3e-8a26-7b1d0c9e4f52';

describe('decideSessionChange', () => {
  const signedInAsX: LocalSession = { status: 'authenticated', userId: USER_X };

  it.each<[string, LocalSession, SessionChange, SessionChangeAction]>([
    [
      'X here, X signed in elsewhere',
      signedInAsX,
      { type: 'signed-in', userId: USER_X },
      'ignore',
    ],
    [
      'X here, Y signed in elsewhere',
      signedInAsX,
      { type: 'signed-in', userId: USER_Y },
      'end',
    ],
    [
      'X here, X signed out elsewhere',
      signedInAsX,
      { type: 'signed-out', userId: USER_X },
      'end',
    ],
    [
      'X here, Y signed out elsewhere',
      signedInAsX,
      { type: 'signed-out', userId: USER_Y },
      'ignore',
    ],
    [
      'anonymous, a sign-in elsewhere',
      { status: 'anonymous' },
      { type: 'signed-in', userId: USER_Y },
      'ignore',
    ],
    [
      'anonymous, a sign-out elsewhere',
      { status: 'anonymous' },
      { type: 'signed-out', userId: USER_X },
      'ignore',
    ],
    [
      'loading, a sign-in elsewhere',
      { status: 'pending' },
      { type: 'signed-in', userId: USER_Y },
      'restart',
    ],
    [
      'loading, a sign-out elsewhere',
      { status: 'pending' },
      { type: 'signed-out', userId: USER_X },
      'restart',
    ],
    [
      'load failed, a sign-in elsewhere',
      { status: 'error' },
      { type: 'signed-in', userId: USER_Y },
      'forget-token',
    ],
    [
      'load failed, a sign-out elsewhere',
      { status: 'error' },
      { type: 'signed-out', userId: USER_X },
      'forget-token',
    ],
  ])('%s: %#', (_label, local, change, expected) => {
    expect(decideSessionChange(local, change)).toBe(expected);
  });
});

describe('session channel', () => {
  const unsubscribers: Array<() => void> = [];

  /** Subscribes this tab; the subscription ends after the test. */
  function subscribe(listener: (change: SessionChange) => void): () => void {
    const unsubscribe = subscribeToSessionChanges(listener);
    unsubscribers.push(unsubscribe);
    return unsubscribe;
  }

  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  });

  afterEach(() => {
    for (const unsubscribe of unsubscribers.splice(0)) {
      unsubscribe();
    }
    FakeBroadcastChannel.reset();
    vi.unstubAllGlobals();
  });

  /** Another tab: a channel of its own, and every message it receives. */
  function otherTab(): { channel: FakeBroadcastChannel; received: unknown[] } {
    const channel = new FakeBroadcastChannel(SESSION_CHANNEL_NAME);
    const received: unknown[] = [];
    channel.onmessage = (event) => {
      received.push(event.data);
    };
    return { channel, received };
  }

  it('passes a session change of another tab to the listener', async () => {
    const listener = vi.fn();
    subscribe(listener);
    const other = otherTab();

    other.channel.postMessage({ v: 1, type: 'signed-in', userId: USER_Y });
    await flushChannelMessages();

    expect(listener).toHaveBeenCalledWith({
      type: 'signed-in',
      userId: USER_Y,
    });
  });

  it('sends only the version, the type and the user id to other tabs', async () => {
    subscribe(vi.fn());
    const other = otherTab();

    publishSessionChange({ type: 'signed-out', userId: USER_X });
    await flushChannelMessages();

    expect(other.received).toEqual([
      { v: 1, type: 'signed-out', userId: USER_X },
    ]);
  });

  it('never delivers a change back to the tab that published it', async () => {
    const listener = vi.fn();
    subscribe(listener);

    publishSessionChange({ type: 'signed-in', userId: USER_X });
    await flushChannelMessages();

    expect(listener).not.toHaveBeenCalled();
  });

  it('publishes through a channel for one post when the tab does not listen, and closes it', async () => {
    const other = otherTab();

    publishSessionChange({ type: 'signed-in', userId: USER_X });
    await flushChannelMessages();

    expect(other.received).toEqual([
      { v: 1, type: 'signed-in', userId: USER_X },
    ]);
    expect(FakeBroadcastChannel.openCount(SESSION_CHANNEL_NAME)).toBe(1);
  });

  it.each([
    ['an unknown version', { v: 2, type: 'signed-in', userId: USER_Y }],
    ['an unknown type', { v: 1, type: 'renamed', userId: USER_Y }],
    [
      'a user id that is not a uuid',
      { v: 1, type: 'signed-out', userId: 'jane' },
    ],
    ['a message that is not an object', 'signed-out'],
  ])(
    'ignores %s, with a warning that carries no message data',
    async (_label, message) => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      const listener = vi.fn();
      subscribe(listener);
      const other = otherTab();

      other.channel.postMessage(message);
      await flushChannelMessages();

      expect(listener).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith('session change message ignored', {
        channel: SESSION_CHANNEL_NAME,
      });
    },
  );

  it('stops listening and closes the channel when unsubscribed', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const other = otherTab();

    unsubscribe();
    other.channel.postMessage({ v: 1, type: 'signed-in', userId: USER_Y });
    await flushChannelMessages();

    expect(listener).not.toHaveBeenCalled();
    expect(FakeBroadcastChannel.openCount(SESSION_CHANNEL_NAME)).toBe(1);
  });
});

describe('session channel without BroadcastChannel', () => {
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('publishes nothing and subscribes to nothing, without throwing', () => {
    expect(() => {
      publishSessionChange({ type: 'signed-in', userId: USER_X });
    }).not.toThrow();
    const unsubscribe = subscribeToSessionChanges(vi.fn());

    expect(() => {
      unsubscribe();
    }).not.toThrow();
  });
});
