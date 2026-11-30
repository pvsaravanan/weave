import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { idb, idbMock } from '@weave/test-utils/idbMock';

/** setMany / delMany go through `io`, so a test can make writes fail */
const io = vi.hoisted(() => ({ setMany: null as null | ((e: [string, unknown][]) => Promise<void>), delMany: null as null | ((k: string[]) => Promise<void>) }));
vi.mock('idb-keyval', async () => {
  const { idbMock: m } = await import('@weave/test-utils/idbMock');
  return {
    ...m,
    setMany: (e: [string, unknown][]) => (io.setMany ?? m.setMany)(e),
    delMany: (k: string[]) => (io.delMany ?? m.delMany)(k),
  };
});

/** Fresh store module, as after a page reload, with saved data loaded. */
async function boot() {
  vi.resetModules();
  const mod = await import('../src/store');
  await mod.hydrate();
  await mod.loadHistory();
  return mod;
}

const realSetMany = idbMock.setMany;
const quota = () => new DOMException('full', 'QuotaExceededError');
const title = (id: string) => (idb.get('weave-doc:' + id) as { title: string } | undefined)?.title;

describe('failed saves', () => {
  beforeEach(() => {
    idb.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    io.setMany = null;
    io.delMany = null;
    vi.useRealTimers();
  });

  it('keeps saving after a write fails, and rewrites what the failed write held', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'a0' });
    const b = s.createDoc({ title: 'b0' });
    await mod.flushNow();

    const statuses: boolean[] = [];
    mod.onSaveStatus((st) => statuses.push(st.ok));
    io.setMany = async () => {
      throw quota();
    };
    s.updateDoc(a, (d) => void (d.title = 'a1'));
    await mod.flushNow();
    expect(title(a)).toBe('a0');
    const st = mod.getSaveStatus();
    expect(st.ok).toBe(false);
    expect(!st.ok && st.quota).toBe(true);
    expect(mod.hasUnsavedChanges()).toBe(true);

    // storage works again: the next save carries the earlier, failed change along with the new one
    io.setMany = null;
    s.updateDoc(b, (d) => void (d.title = 'b1'));
    await mod.flushNow();
    expect(title(a)).toBe('a1');
    expect(title(b)).toBe('b1');
    expect(mod.getSaveStatus().ok).toBe(true);
    expect(statuses).toEqual([false, true]);

    const after = await boot();
    expect(after.useStore.getState().docs[a].title).toBe('a1');
  });

  it('retries on its own when nothing else changes', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'a0' });
    await mod.flushNow();

    let fail = true;
    io.setMany = async (entries) => {
      if (fail) throw quota();
      return realSetMany(entries);
    };
    s.updateDoc(a, (d) => void (d.title = 'a1'));
    await mod.flushNow();
    expect(title(a)).toBe('a0');

    fail = false;
    await vi.advanceTimersByTimeAsync(1000); // first retry
    expect(title(a)).toBe('a1');
    expect(mod.hasUnsavedChanges()).toBe(false);
  });

  it('retries a failed delete', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'gone' });
    await mod.flushNow();

    io.delMany = async () => {
      throw new Error('boom');
    };
    s.deleteDoc(a);
    await mod.flushNow();
    expect(idb.has('weave-doc:' + a)).toBe(true);

    io.delMany = null;
    await mod.flushNow();
    expect(idb.has('weave-doc:' + a)).toBe(false);
  });

  it('does not resurrect an edit made after the failed write', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'a0' });
    await mod.flushNow();

    let release!: () => void;
    io.setMany = () =>
      new Promise((_, reject) => {
        release = () => reject(quota());
      });
    s.updateDoc(a, (d) => void (d.title = 'a1'));
    const first = mod.flushNow();
    while (!release) await Promise.resolve(); // the first write is now in flight
    // a newer edit is queued while the first write is still pending, then the first one fails
    s.updateDoc(a, (d) => void (d.title = 'a2'));
    io.setMany = null;
    const second = mod.flushNow();
    release();
    await first;
    await second;
    await mod.flushNow();
    expect(title(a)).toBe('a2');
  });
});
