import { z } from 'zod';
import { logger } from '@/shared/lib';

/** The channel that tells the other tabs of this origin about sign-ins and sign-outs. */
export const SESSION_CHANNEL_NAME = 'job-tracker:session';

/**
 * A session change as it travels between tabs. It carries the user id only: never a token, an
 * email or anything else. `v` is the message version; a tab ignores a version it does not know.
 */
const sessionMessageSchema = z.discriminatedUnion('type', [
  z.object({ v: z.literal(1), type: z.literal('signed-in'), userId: z.uuid() }),
  z.object({
    v: z.literal(1),
    type: z.literal('signed-out'),
    userId: z.uuid(),
  }),
]);

/** A session change as this tab sees it: the message without its version. */
export type SessionChange = Omit<z.infer<typeof sessionMessageSchema>, 'v'>;

/** The session of this tab, as far as a session change from another tab is concerned. */
export type LocalSession =
  | { status: 'authenticated'; userId: string }
  | { status: 'anonymous' | 'pending' | 'error' };

/** What this tab does about a session change in another tab. */
export type SessionChangeAction = 'end' | 'restart' | 'forget-token' | 'ignore';

/**
 * Decides what a session change in another tab means for this tab:
 * - Signed in as X here: a sign-in as someone else, or X signing out, ends the session (the shared
 *   refresh cookie no longer belongs to X). X signing in again, or someone else signing out, does
 *   not concern this tab.
 * - Anonymous: nothing to end. Following a sign-in made elsewhere is out of scope.
 * - Still loading: the load may have refreshed with the cookie that just changed hands, so it is
 *   restarted and loads whoever the cookie belongs to now.
 * - Load failed: no user data is shown. The token in memory may still be the earlier user's (the
 *   refresh worked, `/auth/me` did not), so it is forgotten: "Try again" then refreshes, and the
 *   refresh refuses a token of another user. The token session itself is kept, because ending it
 *   would drop a rate-limit wait.
 */
export function decideSessionChange(
  local: LocalSession,
  change: SessionChange,
): SessionChangeAction {
  switch (local.status) {
    case 'authenticated': {
      const sameUser = change.userId === local.userId;
      const ends = change.type === 'signed-in' ? !sameUser : sameUser;
      return ends ? 'end' : 'ignore';
    }
    case 'pending':
      return 'restart';
    case 'error':
      return 'forget-token';
    case 'anonymous':
      return 'ignore';
  }
}

/**
 * The channel this tab listens on. Publishing goes through it too: a `BroadcastChannel` never
 * receives its own messages, so this tab does not react to its own sign-in or sign-out.
 */
let tabChannel: BroadcastChannel | null = null;

/** True when the browser has `BroadcastChannel`; read at call time, so tests can remove it. */
function hasBroadcastChannel(): boolean {
  return typeof BroadcastChannel !== 'undefined';
}

/**
 * Tells the other tabs about a sign-in or a sign-out in this tab. Does nothing without
 * `BroadcastChannel`: the refresh then refuses a token of another user on its own.
 */
export function publishSessionChange(change: SessionChange): void {
  if (!hasBroadcastChannel()) {
    return;
  }
  const message = { v: 1, type: change.type, userId: change.userId };
  if (tabChannel !== null) {
    tabChannel.postMessage(message);
    return;
  }
  // Nobody listens in this tab (for example before the app has mounted): a channel for one post.
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.postMessage(message);
  channel.close();
}

/**
 * Calls `listener` with every session change announced by another tab. A message that does not
 * match the schema is ignored with a warning that carries no message data. Returns the function
 * that closes the channel. Only one subscription per tab is expected (the app root).
 */
export function subscribeToSessionChanges(
  listener: (change: SessionChange) => void,
): () => void {
  if (!hasBroadcastChannel()) {
    return () => {};
  }
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  tabChannel = channel;
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const result = sessionMessageSchema.safeParse(event.data);
    if (!result.success) {
      logger.warn('session change message ignored', {
        channel: SESSION_CHANNEL_NAME,
      });
      return;
    }
    listener({ type: result.data.type, userId: result.data.userId });
  };
  return () => {
    channel.close();
    if (tabChannel === channel) {
      tabChannel = null;
    }
  };
}
