/**
 * A stand-in for `navigator.locks` (jsdom has none): one exclusive lock per name, shared by
 * "tabs". The code under test is one tab; `holdFromOtherTab` plays another tab that holds a lock.
 */
export class FakeLockManager {
  readonly requestedNames: string[] = [];
  private readonly held = new Set<string>();
  /** The tail of the wait queue of each lock name, so different names never wait for each other. */
  private readonly queues = new Map<string, Promise<void>>();

  isHeld(name: string): boolean {
    return this.held.has(name);
  }

  request<T>(name: string, callback: () => Promise<T>): Promise<T> {
    this.requestedNames.push(name);
    const tail = this.queues.get(name) ?? Promise.resolve();
    const run = tail.then(async () => {
      this.held.add(name);
      try {
        return await callback();
      } finally {
        this.held.delete(name);
      }
    });
    this.queues.set(
      name,
      run.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  }

  /** Takes the lock as another tab would; it is held until the returned function is called. */
  holdFromOtherTab(name: string): () => void {
    let release: () => void = () => {};
    const released = new Promise<void>((done) => {
      release = done;
    });
    void this.request(name, () => released);
    return release;
  }
}

/** Installs `locks` as `navigator.locks`; pair it with `uninstallLockManager` in `afterEach`. */
export function installLockManager(locks: object): void {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: locks,
  });
}

export function uninstallLockManager(): void {
  Reflect.deleteProperty(navigator, 'locks');
}
