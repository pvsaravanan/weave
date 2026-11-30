import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { idb } from '@weave/test-utils/idbMock';

/** setMany goes through `io`, so a test can make IndexedDB writes hang or fail */
const io = vi.hoisted(() => ({ setMany: null as null | ((e: [string, unknown][]) => Promise<void>) }));
vi.mock('idb-keyval', async () => {
  const { idbMock: m } = await import('@weave/test-utils/idbMock');
  return { ...m, setMany: (e: [string, unknown][]) => (io.setMany ?? m.setMany)(e) };
});

/** Fresh store module, as after closing and reopening the tab. */
async function boot() {
  vi.resetModules();
  const mod = await import('../src/store');
  await mod.hydrate();
  await mod.loadHistory();
  return mod;
}
const stored = (id: string) => (idb.get('weave-doc:' + id) as { title: string } | undefined)?.title;
const journal = () => localStorage.getItem('weave-unsaved');

beforeEach(() => {
  idb.clear();
  localStorage.clear();
  io.setMany = null;
});
afterEach(() => {
  io.setMany = null;
});

describe('unload journal (#24)', () => {
  it('recovers typing whose IndexedDB write never finished because the tab closed', async () => {
    let mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const id = s.createDoc({ title: 'before' });
    await mod.flushNow();
    expect(stored(id)).toBe('before');

    io.setMany = () => new Promise(() => {}); // the tab closes mid-write: it never completes
    mod.useStore.getState().updateDoc(id, (d) => void (d.title = 'typed just before closing'));
    void mod.flushNow();
    mod.writeJournal(); // what pagehide / visibilitychange do
    expect(stored(id)).toBe('before');
    expect(journal()).not.toBeNull();

    io.setMany = null;
    mod = await boot();
    expect(mod.useStore.getState().docs[id].title).toBe('typed just before closing');
    // the first save writes it properly and drops the journal
    await mod.flushNow();
    expect(stored(id)).toBe('typed just before closing');
    expect(journal()).toBeNull();
  });

  it('keeps no journal when everything is already saved', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    s.createDoc({ title: 'saved' });
    await mod.flushNow();
    mod.writeJournal();
    expect(journal()).toBeNull();
  });

  it('replays deletions and workspace changes too', async () => {
    let mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const gone = s.createDoc({ title: 'delete me' });
    await mod.flushNow();
    io.setMany = () => new Promise(() => {});
    mod.useStore.getState().deleteDoc(gone);
    const wid = mod.useStore.getState().createWorkspace('Made at the last second');
    mod.writeJournal();
    io.setMany = null;
    mod = await boot();
    const st = mod.useStore.getState();
    expect(st.docs[gone]).toBeUndefined();
    expect(st.workspaces[wid]?.name).toBe('Made at the last second');
  });

  it('a tab handing over after a failed final write passes its changes on', async () => {
    let mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const id = s.createDoc({ title: 'v1' });
    await mod.flushNow();
    io.setMany = async () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    mod.useStore.getState().updateDoc(id, (d) => void (d.title = 'v2'));
    await mod.suspendPersistence();
    expect(stored(id)).toBe('v1');
    io.setMany = null;
    mod = await boot(); // the tab taking over
    expect(mod.useStore.getState().docs[id].title).toBe('v2');
  });

  it('a tab that never loaded the data writes no journal', async () => {
    vi.resetModules();
    const mod = await import('../src/store'); // not hydrated: e.g. blocked by another tab
    mod.useStore.setState({ docs: { x: { id: 'x' } as never } });
    mod.writeJournal();
    expect(journal()).toBeNull();
  });
});

describe('moving page sections (#17)', () => {
  it('moves a section without touching canvas z-order', async () => {
    const mod = await boot();
    const { elementOps, pageNotes } = await import('../src/ops');
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = mod.newNote([mod.newBlock('paragraph', 'A')]);
    const b = mod.newNote([mod.newBlock('paragraph', 'B')]);
    const c = mod.newNote([mod.newBlock('paragraph', 'C')]);
    const id = s.createDoc({ elements: [a, b, c] });
    elementOps(id).movePageSection(c.id, -1);
    const d = mod.useStore.getState().docs[id];
    expect(pageNotes(d).map((n) => n.blocks[0].text)).toEqual(['A', 'C', 'B']);
    expect(d.elements.map((e) => e.id)).toEqual([a.id, b.id, c.id]);
    elementOps(id).movePageSection(a.id, -1); // already first: no change
    expect(pageNotes(mod.useStore.getState().docs[id]).map((n) => n.blocks[0].text)).toEqual(['A', 'C', 'B']);
    mod.useStore.getState().undo(id);
    expect(pageNotes(mod.useStore.getState().docs[id]).map((n) => n.blocks[0].text)).toEqual(['A', 'B', 'C']);
  });
});
