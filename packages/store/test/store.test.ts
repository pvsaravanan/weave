import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock, historyBoundary, exportWorkspace } = await import('../src/store');
const { blockOps, elementOps, getNote } = await import('../src/ops');

describe('store', () => {
  let wid: string;
  beforeEach(() => {
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    wid = useStore.getState().createWorkspace('Test');
  });

  it('creates docs with a page note', () => {
    const id = useStore.getState().createDoc({ title: 'A' });
    const d = useStore.getState().docs[id];
    expect(d.workspaceId).toBe(wid);
    expect(d.elements).toHaveLength(1);
    expect(d.elements[0].type).toBe('note');
  });

  it('edits blocks and supports undo/redo', () => {
    const id = useStore.getState().createDoc({ blocks: [newBlock('paragraph', 'one')] });
    const note = useStore.getState().docs[id].elements[0];
    const ops = blockOps(id, note.id);
    historyBoundary(id);
    ops.insertAfter((note as { blocks: { id: string }[] }).blocks[0].id, newBlock('paragraph', 'two'));
    expect(getNote(useStore.getState().docs[id], note.id)!.blocks.map((b) => b.text)).toEqual(['one', 'two']);
    useStore.getState().undo(id);
    expect(getNote(useStore.getState().docs[id], note.id)!.blocks.map((b) => b.text)).toEqual(['one']);
    useStore.getState().redo(id);
    expect(getNote(useStore.getState().docs[id], note.id)!.blocks.map((b) => b.text)).toEqual(['one', 'two']);
  });

  it('splits a long burst of edits into several undo steps', () => {
    vi.useFakeTimers();
    try {
      const id = useStore.getState().createDoc({ title: '' });
      const t0 = Date.now();
      // 20 edits, 300ms apart: continuous typing for 6 seconds
      for (let i = 1; i <= 20; i++) {
        vi.setSystemTime(t0 + i * 300);
        useStore.getState().updateDoc(id, (d) => void (d.title = 'x'.repeat(i)));
      }
      useStore.getState().undo(id);
      // one undo must not wipe everything (old behaviour merged all 20 edits)
      expect(useStore.getState().docs[id].title.length).toBeGreaterThan(10);
      let steps = 1;
      while (useStore.getState().undo(id)) steps++;
      expect(steps).toBeGreaterThanOrEqual(3);
      expect(useStore.getState().docs[id].title).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('merges a block into the previous one', () => {
    const a = newBlock('paragraph', 'Hello ');
    const b = newBlock('paragraph', '<b>world</b>');
    const id = useStore.getState().createDoc({ blocks: [a, b] });
    const noteId = useStore.getState().docs[id].elements[0].id;
    expect(blockOps(id, noteId).mergeUp(b.id)).toBe(a.id);
    expect(getNote(useStore.getState().docs[id], noteId)!.blocks).toMatchObject([{ text: 'Hello <b>world</b>' }]);
  });

  it('backspace never deletes a database above; drops an empty line instead', () => {
    const db = newBlock('database', '', { db: { title: '', columns: [], rows: [], view: 'table' } });
    const empty = newBlock('paragraph', '');
    const full = newBlock('paragraph', 'text');
    const id = useStore.getState().createDoc({ blocks: [db, empty] });
    const noteId = useStore.getState().docs[id].elements[0].id;
    const ops = blockOps(id, noteId);
    expect(ops.mergeUp(empty.id)).toBe(db.id);
    expect(getNote(useStore.getState().docs[id], noteId)!.blocks.map((b) => b.type)).toEqual(['database']);
    ops.insertAfter(db.id, full);
    expect(ops.mergeUp(full.id)).toBeNull();
    expect(getNote(useStore.getState().docs[id], noteId)!.blocks.map((b) => b.type)).toEqual(['database', 'paragraph']);
  });

  it('keeps one note and detaches connectors when elements are removed', () => {
    const id = useStore.getState().createDoc({ mode: 'edgeless' });
    const noteId = useStore.getState().docs[id].elements[0].id;
    elementOps(id).add({ id: 'c1', type: 'connector', x: 0, y: 0, w: 1, h: 1, source: { id: noteId, x: 5, y: 5 }, target: { x: 50, y: 50 }, stroke: 'x', strokeWidth: 2, curved: false, arrow: true });
    elementOps(id).remove([noteId]);
    const els = useStore.getState().docs[id].elements;
    expect(els.some((e) => e.type === 'note')).toBe(true);
    const c = els.find((e) => e.id === 'c1');
    expect(c && c.type === 'connector' && c.source.id).toBeUndefined();
  });

  it('trash, restore and delete', () => {
    const s = useStore.getState();
    const id = s.createDoc({ title: 'T' });
    const col = s.createCollection(wid, 'C');
    s.toggleInCollection(col, id);
    s.trashDoc(id);
    expect(useStore.getState().docs[id].trashed).toBe(true);
    s.restoreDoc(id);
    expect(useStore.getState().docs[id].trashed).toBe(false);
    s.deleteDoc(id);
    expect(useStore.getState().docs[id]).toBeUndefined();
    expect(useStore.getState().collections[col].docIds).toEqual([]);
  });

  it('exports and re-imports a workspace with remapped ids', () => {
    const s = useStore.getState();
    const target = s.createDoc({ title: 'Target' });
    const tag = s.createTag(wid, 'x');
    const src = s.createDoc({
      title: 'Src',
      tags: [tag],
      blocks: [newBlock('paragraph', `<span class="doc-ref" data-doc-id="${target}" contenteditable="false">Target</span>`), newBlock('linked', '', { docId: target })],
    });
    const data = JSON.parse(JSON.stringify(exportWorkspace(wid)));
    const nw = useStore.getState().importWorkspace(data);
    const docs = Object.values(useStore.getState().docs).filter((d) => d.workspaceId === nw);
    expect(docs).toHaveLength(2);
    const newTarget = docs.find((d) => d.title === 'Target')!;
    const newSrc = docs.find((d) => d.title === 'Src')!;
    expect(newSrc.id).not.toBe(src);
    const blocks = (newSrc.elements[0] as { blocks: { text: string; docId?: string }[] }).blocks;
    expect(blocks[0].text).toContain(`data-doc-id="${newTarget.id}"`);
    expect(blocks[1].docId).toBe(newTarget.id);
    expect(newSrc.tags[0]).not.toBe(tag);
    expect(useStore.getState().tags[newSrc.tags[0]].workspaceId).toBe(nw);
  });
});
