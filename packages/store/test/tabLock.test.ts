import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTabLock, type ChannelLike, type LockManagerLike } from '../src/tabLock';
import { idb, writes } from '@weave/test-utils/idbMock';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

type Cb = (lock: unknown) => unknown;

/** In-memory navigator.locks: one holder per name, FIFO queue for waiting requests. */
function fakeLocks(): LockManagerLike {
  const held = new Set<string>();
  const queues = new Map<string, { cb: Cb; resolve: (v: unknown) => void; reject: (e: unknown) => void }[]>();
  const grantNext = (name: string) => {
    const next = held.has(name) ? undefined : queues.get(name)?.shift();
    if (!next) return;
    held.add(name);
    Promise.resolve()
      .then(() => next.cb({ name }))
      .then(next.resolve, next.reject)
      .finally(() => {
        held.delete(name);
        grantNext(name);
      });
  };
  return {
    request(name, ...args) {
      const [opts, cb] = args.length === 2 ? args : [{} as { ifAvailable?: boolean }, args[0]];
      return new Promise((resolve, reject) => {
        if (opts.ifAvailable && held.has(name)) {
          Promise.resolve(cb(null)).then(resolve, reject);
          return;
        }
        if (!queues.has(name)) queues.set(name, []);
        queues.get(name)!.push({ cb, resolve, reject });
        grantNext(name);
      });
    },
  };
}

/** Fake BroadcastChannel bus: messages reach every other channel opened on it, not the sender. */
function fakeBus() {
  const channels: { listeners: ((e: { data: unknown }) => void)[]; self: ChannelLike }[] = [];
  return {
    open(): ChannelLike {
      const listeners: ((e: { data: unknown }) => void)[] = [];
      const self: ChannelLike = {
        postMessage(data) {
          for (const c of channels) if (c.self !== self) c.listeners.forEach((l) => l({ data }));
        },
        addEventListener(_type, fn) {
          listeners.push(fn);
        },
      };
      channels.push({ listeners, self });
      return self;
    },
  };
}

describe('tab lock', () => {
  it('first tab becomes owner, second is blocked', async () => {
    const locks = fakeLocks();
    const bus = fakeBus();
    const a = createTabLock({ locks, openChannel: () => bus.open() });
    const b = createTabLock({ locks, openChannel: () => bus.open() });
    expect(await a.acquire()).toBe('owner');
    expect(await b.acquire()).toBe('blocked');
  });

  it('waitForOwnership takes the lock from the owner after it releases on takeover', async () => {
    const locks = fakeLocks();
    const bus = fakeBus();
    const a = createTabLock({ locks, openChannel: () => bus.open() });
    const b = createTabLock({ locks, openChannel: () => bus.open() });
    const c = createTabLock({ locks, openChannel: () => bus.open() });

    let takeovers = 0;
    a.onTakeoverRequested(() => {
      takeovers++;
      a.release();
    });
    expect(await a.acquire()).toBe('owner');
    expect(await b.acquire()).toBe('blocked');

    await b.waitForOwnership();
    expect(takeovers).toBe(1);
    // b now holds the lock, so c is blocked and a is no longer the owner
    expect(await c.acquire()).toBe('blocked');
    expect(await a.acquire()).toBe('blocked');
  });

  it('without Web Locks every tab is the owner and takeover is a no-op', async () => {
    const a = createTabLock({ locks: undefined });
    const b = createTabLock({ locks: undefined });
    expect(await a.acquire()).toBe('owner');
    expect(await b.acquire()).toBe('owner');
    a.onTakeoverRequested(() => {
      throw new Error('should not be called');
    });
    await expect(b.waitForOwnership()).resolves.toBeUndefined();
    a.release();
  });
});

describe('suspendPersistence', () => {
  beforeEach(() => {
    idb.clear();
    writes.length = 0;
  });

  it('after suspendPersistence, later edits and flushes write nothing', async () => {
    vi.resetModules();
    const mod = await import('../src/store');
    await mod.hydrate();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    await mod.flushNow();
    writes.length = 0;

    await mod.suspendPersistence();
    s.createDoc({ title: 'after takeover' });
    await mod.flushNow();
    expect(writes).toEqual([]);
  });
});
