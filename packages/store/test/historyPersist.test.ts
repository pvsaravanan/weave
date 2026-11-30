import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idb, writes } from '@weave/test-utils/idbMock';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

/** Fresh store module, as after a page reload, with saved data loaded. */
async function boot() {
  vi.resetModules();
  const mod = await import('../src/store');
  await mod.hydrate();
  await mod.loadHistory();
  return mod;
}

describe('incremental persistence', () => {
  beforeEach(() => {
    idb.clear();
    writes.length = 0;
  });

  it('saves docs, meta and history as separate records and restores them, undo included', async () => {
    let mod = await boot();
    let s = mod.useStore.getState();
    s.createWorkspace('W');
    const id = s.createDoc({ title: 'v0' });
    s.updateDoc(id, (d) => void (d.title = 'v1'));
    mod.historyBoundary(id);
    s.updateDoc(id, (d) => void (d.title = 'v2'));
    await mod.flushNow();
    expect([...idb.keys()].sort()).toEqual(['weave-doc:' + id, 'weave-hist:' + id, 'weave-meta']);

    mod = await boot();
    s = mod.useStore.getState();
    expect(s.docs[id].title).toBe('v2');
    expect(Object.values(s.workspaces).map((w) => w.name)).toEqual(['W']);
    expect(s.undo(id)).toBe(true);
    expect(mod.useStore.getState().docs[id].title).toBe('v1');
    expect(s.undo(id)).toBe(true);
    expect(mod.useStore.getState().docs[id].title).toBe('v0');
    expect(s.redo(id)).toBe(true);
    expect(mod.useStore.getState().docs[id].title).toBe('v1');
  });

  it('only writes what changed', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'A' });
    const b = s.createDoc({ title: 'B' });
    await mod.flushNow();
    writes.length = 0;

    s.updateDoc(a, (d) => void (d.title = 'A2'));
    await mod.flushNow();
    expect(writes.sort()).toEqual(['weave-doc:' + a, 'weave-hist:' + a]); // not B, not meta

    writes.length = 0;
    s.updateDoc(b, (d) => void (d.viewport = { x: 1, y: 2, zoom: 1 }), { history: false, touch: false });
    await mod.flushNow();
    expect(writes).toEqual(['weave-doc:' + b]); // no history change → no history write

    writes.length = 0;
    s.setSettings({ theme: 'dark' });
    await mod.flushNow();
    expect(writes).toEqual(['weave-meta']);

    writes.length = 0;
    await mod.flushNow();
    expect(writes).toEqual([]); // nothing changed, nothing written
  });

  it('removes records of deleted docs and cleared history', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    s.createWorkspace('W');
    const a = s.createDoc({ title: 'A' });
    s.updateDoc(a, (d) => void (d.title = 'A2'));
    const b = s.createDoc({ title: 'B' });
    s.updateDoc(b, (d) => void (d.title = 'B2'));
    await mod.flushNow();
    s.deleteDoc(a);
    await mod.flushNow();
    expect(idb.has('weave-doc:' + a)).toBe(false);
    expect(idb.has('weave-hist:' + a)).toBe(false);
    expect(idb.has('weave-hist:' + b)).toBe(true);
    mod.clearHistory();
    await mod.flushNow();
    expect(idb.has('weave-hist:' + b)).toBe(false);
    expect(idb.has('weave-doc:' + b)).toBe(true);
  });

  it('migrates the old single-blob format and deletes it', async () => {
    const legacyDoc = {
      id: 'old1', workspaceId: 'w1', title: 'Legacy', mode: 'page', createdAt: 1, updatedAt: 1, trashed: false, favorite: false, tags: [],
      elements: [{ id: 'n', type: 'note', x: 0, y: 0, w: 1, h: 1, background: '', inPage: true, blocks: [{ id: 'b', type: 'paragraph', text: 'hi' }] }],
    };
    idb.set('weave-store', JSON.stringify({
      state: {
        workspaces: { w1: { id: 'w1', name: 'Old WS', color: '#000', createdAt: 1 } },
        docs: { old1: legacyDoc }, tags: {}, collections: {}, settings: { theme: 'dark', font: 'serif' }, currentWorkspaceId: 'w1', recent: [],
      },
      version: 1,
    }));
    const { encodeHistory } = await import('../src/historyCodec');
    idb.set('weave-history', encodeHistory(new Map([['old1', { past: [{ doc: { ...legacyDoc, title: 'Before' } as never }], future: [] }]])));

    const mod = await boot();
    const s = mod.useStore.getState();
    expect(s.docs.old1.title).toBe('Legacy');
    expect(s.settings.theme).toBe('dark');
    expect(s.settings.sidebarOpen).toBe(true); // defaults fill in new settings
    expect('font' in s.settings).toBe(false); // the old content-font setting is dropped
    await mod.flushNow();
    expect(idb.has('weave-store')).toBe(false);
    expect(idb.has('weave-history')).toBe(false);
    expect(idb.has('weave-doc:old1')).toBe(true);
    expect(idb.has('weave-hist:old1')).toBe(true);
    expect(s.undo('old1')).toBe(true);
    expect(mod.useStore.getState().docs.old1.title).toBe('Before');
  });

  it('never overwrites saved data before loading it', async () => {
    idb.set('weave-meta', { workspaces: { w: { id: 'w', name: 'Keep', color: '', createdAt: 1 } }, tags: {}, collections: {}, settings: {}, currentWorkspaceId: 'w', recent: [] });
    vi.resetModules();
    const mod = await import('../src/store');
    mod.useStore.setState({ workspaces: {} }); // a change before hydrate()
    await mod.flushNow();
    expect((idb.get('weave-meta') as { workspaces: Record<string, unknown> }).workspaces.w).toBeTruthy();
  });
});

describe('undo history in workspace export', () => {
  beforeEach(() => idb.clear());

  it('imports history with remapped ids and unique transaction ids', async () => {
    const mod = await boot();
    const s = mod.useStore.getState();
    const wid = s.createWorkspace('Src');
    const tag = s.createTag(wid, 'T');
    const target = s.createDoc({ title: 'Target' });
    const id = s.createDoc({ title: 'v0', tags: [tag] });
    mod.transaction(() => {
      s.updateDoc(id, (d) => {
        d.title = 'v1';
        const n = d.elements[0];
        if (n.type === 'note') n.blocks[0].text = `<span class="doc-ref" data-doc-id="${target}" contenteditable="false">Target</span>`;
      });
      s.updateDoc(target, (d) => void (d.title = 'Target 2'));
    });

    const withH = JSON.parse(JSON.stringify(mod.exportWorkspace(wid, { history: true })));
    const without = JSON.parse(JSON.stringify(mod.exportWorkspace(wid)));
    expect(typeof withH.history).toBe('string');
    expect(without.history).toBeUndefined();

    const w2 = s.importWorkspace(withH);
    const w3 = s.importWorkspace(withH);
    const docsOf = (w: string) => Object.values(mod.useStore.getState().docs).filter((d) => d.workspaceId === w);
    const copy = docsOf(w2).find((d) => d.title === 'v1')!;
    const copyTarget = docsOf(w2).find((d) => d.title === 'Target 2')!;
    const other = docsOf(w3).find((d) => d.title === 'v1')!;
    const otherTarget = docsOf(w3).find((d) => d.title === 'Target 2')!;
    const text = (d: { elements: unknown[] }) => (d.elements[0] as { blocks: { text: string }[] }).blocks[0].text;
    expect(text(copy)).toContain(`data-doc-id="${copyTarget.id}"`);

    // undo in the first copy reverts both of its docs (one transaction) — and not the second copy
    expect(mod.useStore.getState().undo(copy.id)).toBe(true);
    const st = mod.useStore.getState();
    expect(st.docs[copy.id].title).toBe('v0');
    expect(st.docs[copy.id].workspaceId).toBe(w2);
    expect(st.docs[copy.id].tags.every((t) => st.tags[t]?.workspaceId === w2)).toBe(true);
    expect(st.docs[copyTarget.id].title).toBe('Target');
    expect(st.docs[other.id].title).toBe('v1');
    expect(st.docs[otherTarget.id].title).toBe('Target 2');
    expect(mod.useStore.getState().redo(copyTarget.id)).toBe(true);
    expect(mod.useStore.getState().docs[copy.id].title).toBe('v1');
  });
});
