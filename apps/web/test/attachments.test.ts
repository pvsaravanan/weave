import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idb } from '@weave/test-utils/idbMock';
vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const files = await import('@weave/store/files');
const { useStore, newBlock, historyBoundary, referencedFileIds } = await import('@weave/store/store');
const { databaseText, newDatabase } = await import('@weave/core/database');

const blob = (text: string, type = 'text/plain') => new Blob([text], { type });
const text = async (b: Blob | undefined) => new TextDecoder().decode(await files.readBytes(b!));

describe('attachment storage', () => {
  beforeEach(() => idb.clear());

  it('stores bytes apart from the docs and reads them back', async () => {
    const att = await files.putFile(blob('hello world'), 'note.txt');
    expect(att).toMatchObject({ name: 'note.txt', type: 'text/plain', size: 11 });
    expect(idb.has('weave-file:' + att.id)).toBe(true);
    expect(await text(await files.fileBlob(att.id))).toBe('hello world');
  });

  it('rejects files over 25 MB', async () => {
    const big = { size: files.MAX_FILE_BYTES + 1, type: 'x' } as unknown as Blob;
    await expect(files.putFile(big, 'huge.bin')).rejects.toThrow('larger than 25 MB');
  });

  it('cleans up files nothing refers to', async () => {
    const keep = await files.putFile(blob('a'), 'a.txt');
    const drop = await files.putFile(blob('b'), 'b.txt');
    expect(await files.gcFiles(new Set([keep.id]))).toBe(1);
    expect(idb.has('weave-file:' + keep.id)).toBe(true);
    expect(idb.has('weave-file:' + drop.id)).toBe(false);
  });

  it('round-trips through export / import (base64)', async () => {
    const att = await files.putFile(blob('ünïcode ✓ bytes', 'text/plain'), 'u.txt');
    const out = await files.exportFiles([att.id]);
    idb.clear();
    await files.importFiles(JSON.parse(JSON.stringify(out)));
    expect(await text(await files.fileBlob(att.id))).toBe('ünïcode ✓ bytes');
  });

  it('formats sizes', () => {
    expect([files.formatBytes(900), files.formatBytes(2450), files.formatBytes(5.25 * 1024 * 1024)]).toEqual(['900 B', '2.4 KB', '5.25 MB']);
  });
});

describe('records with attachments and comments', () => {
  beforeEach(() => {
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    useStore.getState().createWorkspace('W');
  });

  it('keeps files referenced by undo history (so undoing a removal works)', () => {
    const db = newDatabase();
    db.rows[0].attachments = [{ id: 'f1', name: 'brief.pdf', type: 'application/pdf', size: 10, addedAt: 1 }];
    const id = useStore.getState().createDoc({ blocks: [newBlock('database', '', { db })] });
    expect(referencedFileIds().has('f1')).toBe(true);
    historyBoundary(id);
    useStore.getState().updateDoc(id, (d) => {
      const n = d.elements[0];
      if (n.type === 'note') n.blocks[0].db!.rows[0].attachments = [];
    });
    // gone from the doc, still referenced by the undo step
    expect(referencedFileIds([useStore.getState().docs[id]]).has('f1')).toBe(false);
    expect(referencedFileIds().has('f1')).toBe(true);
    useStore.getState().undo(id);
    const n = useStore.getState().docs[id].elements[0];
    expect(n.type === 'note' && n.blocks[0].db!.rows[0].attachments![0].name).toBe('brief.pdf');
  });

  it('makes comments and attachment names searchable', () => {
    const db = newDatabase();
    db.rows[0].comments = [{ id: 'c', text: 'Ship it on Friday', author: 'You', createdAt: 1 }];
    db.rows[1].attachments = [{ id: 'f', name: 'Company info.pdf', type: 'application/pdf', size: 1, addedAt: 1 }];
    const all = databaseText(db);
    expect(all).toContain('Ship it on Friday');
    expect(all).toContain('Company info.pdf');
  });
});

const { exportWorkspaceFiles } = await import('@weave/store/store');
const { docPlainText } = await import('../src/components/hooks');

describe('doc attachments and comments', () => {
  let wid: string;
  beforeEach(() => {
    idb.clear();
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    wid = useStore.getState().createWorkspace('W');
  });

  it('are referenced (kept) through undo, duplicates and export', async () => {
    const att = await files.putFile(blob('doc file'), 'spec.txt');
    const s = useStore.getState();
    const id = s.createDoc({ title: 'D' });
    s.updateDoc(id, (d) => void (d.attachments = [att]));
    const copy = s.duplicateDoc(id)!;
    expect(useStore.getState().docs[copy].attachments![0].id).toBe(att.id); // the copy shares the bytes
    historyBoundary(id);
    s.updateDoc(id, (d) => void (d.attachments = []));
    s.deleteDoc(copy);
    expect(referencedFileIds().has(att.id)).toBe(true); // still in undo history
    s.undo(id);
    expect(useStore.getState().docs[id].attachments!.map((a) => a.name)).toEqual(['spec.txt']);
    const exported = await exportWorkspaceFiles(wid);
    expect(Object.keys(exported)).toEqual([att.id]);
  });

  it('comments and attachment names are part of the doc’s searchable text', () => {
    const s = useStore.getState();
    const id = s.createDoc({ title: 'D' });
    s.updateDoc(id, (d) => {
      d.comments = [{ id: 'c', text: 'Looks great, ship it', author: 'You', createdAt: 1 }];
      d.attachments = [{ id: 'a', name: 'Company info.pdf', type: 'application/pdf', size: 1, addedAt: 1 }];
    });
    const text = docPlainText(useStore.getState().docs[id]);
    expect(text).toContain('Looks great, ship it');
    expect(text).toContain('Company info.pdf');
  });
});
