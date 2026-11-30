/**
 * Single-writer election across tabs. Exactly one tab holds the `weave-writer` Web Lock and is the
 * only tab that loads and saves data. Another tab can ask the owner to hand over: it posts a
 * `takeover` message on a BroadcastChannel, the owner stops writing and releases the lock, and the
 * requester is granted it.
 *
 * Without the Web Locks API (old browsers, tests) every tab is treated as the owner, as before.
 */

export const LOCK_NAME = 'weave-writer';
export const CHANNEL_NAME = 'weave-tabs';
const TAKEOVER = 'takeover';

type LockCallback = (lock: unknown) => unknown;

export interface LockManagerLike {
  request(name: string, ...args: [LockCallback] | [{ ifAvailable?: boolean }, LockCallback]): Promise<unknown>;
}

export interface ChannelLike {
  postMessage(data: unknown): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
}

export interface TabLockDeps {
  /** Lock manager; omit the key to use `navigator.locks`, pass `undefined` to simulate no Web Locks. */
  locks?: LockManagerLike | undefined;
  /** Channel factory; defaults to `new BroadcastChannel(CHANNEL_NAME)`. */
  openChannel?: () => ChannelLike;
}

function defaultLocks(): LockManagerLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as unknown as { locks?: LockManagerLike }).locks;
}

function defaultChannel(): ChannelLike {
  return new BroadcastChannel(CHANNEL_NAME) as unknown as ChannelLike;
}

export function createTabLock(deps: TabLockDeps = {}) {
  const locks: LockManagerLike | undefined = 'locks' in deps ? deps.locks : defaultLocks();
  const openChannel = deps.openChannel ?? defaultChannel;

  /** Resolver that releases the lock this tab currently holds (null when not owner). */
  let heldRelease: (() => void) | null = null;
  /** Called when another tab asks for ownership while this tab holds the lock. */
  let takeoverFn: (() => void) | null = null;
  let channel: ChannelLike | null | undefined; // undefined = not opened yet

  function getChannel(): ChannelLike | null {
    if (channel === undefined) {
      channel = null;
      if (locks) {
        try {
          channel = openChannel();
          channel.addEventListener('message', (e) => {
            if (e.data === TAKEOVER && heldRelease && takeoverFn) takeoverFn();
          });
        } catch {
          channel = null; // no BroadcastChannel: takeover requests can't be sent or received
        }
      }
    }
    return channel;
  }

  /** Resolves 'owner' if this tab gets the lock now, 'blocked' if another tab holds it. */
  function acquire(): Promise<'owner' | 'blocked'> {
    if (!locks) return Promise.resolve('owner');
    return new Promise((resolve, reject) => {
      locks
        .request(LOCK_NAME, { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve('blocked');
            return undefined;
          }
          // hold the lock until release() is called
          return new Promise<void>((done) => {
            heldRelease = done;
            resolve('owner');
          });
        })
        .catch(reject);
    });
  }

  /** Asks the current owner to hand over, then resolves once this tab holds the lock. */
  function waitForOwnership(): Promise<void> {
    if (!locks) return Promise.resolve();
    getChannel()?.postMessage(TAKEOVER);
    return new Promise((resolve, reject) => {
      locks
        .request(LOCK_NAME, () => {
          return new Promise<void>((done) => {
            heldRelease = done;
            resolve();
          });
        })
        .catch(reject);
    });
  }

  /** While this tab owns the lock, `fn` runs when another tab asks for it. Returns an unsubscribe. */
  function onTakeoverRequested(fn: () => void): () => void {
    takeoverFn = fn;
    getChannel();
    return () => {
      if (takeoverFn === fn) takeoverFn = null;
    };
  }

  /** Gives up the lock so another tab can take it. */
  function release(): void {
    const done = heldRelease;
    heldRelease = null;
    done?.();
  }

  return { acquire, waitForOwnership, onTakeoverRequested, release };
}

/** The app's tab lock, backed by navigator.locks and the `weave-tabs` channel. */
const tabLock = createTabLock();
export const acquire = tabLock.acquire;
export const waitForOwnership = tabLock.waitForOwnership;
export const onTakeoverRequested = tabLock.onTakeoverRequested;
export const release = tabLock.release;
