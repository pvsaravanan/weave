import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idb } from '@weave/test-utils/idbMock';

/** keys() goes through `io`, so a test can make loading fail (as if IndexedDB were unavailable) */
const io = vi.hoisted(() => ({ fail: false }));
vi.mock('idb-keyval', async () => {
  const { idbMock: m } = await import('@weave/test-utils/idbMock');
  return {
    ...m,
    keys: async () => {
      if (io.fail) throw new Error('boom');
      return m.keys();
    },
  };
});

const META = {
  workspaces: { w: { id: 'w', name: 'Keep', color: '', createdAt: 1 } },
  tags: {},
  collections: {},
  settings: {},
  currentWorkspaceId: 'w',
  recent: [],
};
const DOC = { id: 'x', workspaceId: 'w', title: 'Doc X', mode: 'page', createdAt: 1, updatedAt: 1, trashed: false, favorite: false, tags: [], elements: [] };

/** Fresh store module, as after a page reload. Loads only; the caller decides what happens next. */
async function reload() {
  vi.resetModules();
  const mod = await import('@weave/store/store');
  await mod.hydrate();
  return mod;
}

describe('failed load', () => {
  beforeEach(() => {
    idb.clear();
    io.fail = false;
    idb.set('weave-meta', META);
    idb.set('weave-doc:x', DOC);
  });

  it('never overwrites saved data after a failed load, and records the error', async () => {
    io.fail = true;
    const mod = await reload();
    expect(mod.useStore.getState().loadError).toBe('boom');
    expect(mod.useStore.getState().hydrated).toBe(true);

    mod.useStore.getState().createWorkspace('New');
    await mod.flushNow();

    const meta = idb.get('weave-meta') as typeof META;
    expect(Object.keys(meta.workspaces)).toEqual(['w']);
    expect(meta.workspaces.w.name).toBe('Keep');
    expect(idb.get('weave-doc:x')).toEqual(DOC);
  });

  it('does not seed a starter workspace when loading failed', async () => {
    io.fail = true;
    const mod = await reload();
    const { seedIfEmpty } = await import('../src/onboarding/seed');
    expect(seedIfEmpty()).toBeUndefined();
    expect(mod.useStore.getState().workspaces).toEqual({});
    expect(mod.useStore.getState().docs).toEqual({});
    await mod.flushNow();
    expect((idb.get('weave-meta') as typeof META).workspaces.w.name).toBe('Keep');
  });

  it('loads the saved data normally once storage works again', async () => {
    io.fail = true;
    await reload();
    io.fail = false;
    const mod = await reload();
    const s = mod.useStore.getState();
    expect(s.loadError).toBeNull();
    expect(s.docs.x.title).toBe('Doc X');
    expect(Object.values(s.workspaces).map((w) => w.name)).toEqual(['Keep']);
  });
});
