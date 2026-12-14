/**
 * Values that belong to one signed-in user and live in this tab's sessionStorage. Every key this
 * module writes starts with `USER_STORAGE_PREFIX`, so one call can remove them all when the session
 * ends. Blocked or full storage is ignored: a value that cannot be kept is simply not there next
 * time, and nothing here ever throws into the caller. The module knows nothing about the values.
 */

/** The start of every key this module writes. */
export const USER_STORAGE_PREFIX = 'job-tracker.user.';

/** The start of the keys of one namespace; the user id follows it. */
export function userStoragePrefix(namespace: string): string {
  return `${USER_STORAGE_PREFIX}${namespace}.`;
}

function userKey(namespace: string, userId: string): string {
  return `${userStoragePrefix(namespace)}${userId}`;
}

/** This tab's sessionStorage, or null when the browser blocks it. */
function getStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The value of one user in one namespace, or null when there is none or storage is blocked. */
export function readUserStorage(
  namespace: string,
  userId: string,
): string | null {
  try {
    return getStorage()?.getItem(userKey(namespace, userId)) ?? null;
  } catch {
    return null;
  }
}

/** Keeps a value for one user in one namespace. A blocked or full storage is ignored. */
export function writeUserStorage(
  namespace: string,
  userId: string,
  value: string,
): void {
  try {
    getStorage()?.setItem(userKey(namespace, userId), value);
  } catch {
    // Not kept: the value is simply not there next time.
  }
}

/** Removes a value for one user in one namespace. A blocked storage is ignored. */
export function removeUserStorage(namespace: string, userId: string): void {
  try {
    getStorage()?.removeItem(userKey(namespace, userId));
  } catch {
    // Nothing was kept, so there is nothing to remove.
  }
}

/**
 * Removes every value this module wrote, for every user and namespace, and keeps every other key.
 * Called when a session ends or another user's session starts, so the next user sees none of it.
 */
export function clearUserStorage(): void {
  try {
    const storage = getStorage();
    if (storage === null) return;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key !== null && key.startsWith(USER_STORAGE_PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Blocked storage holds nothing this module could have written.
  }
}
