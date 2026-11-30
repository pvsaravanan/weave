import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Block, Database, NoteElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock, historyBoundary, referencedFileIds } = await import('@weave/store/store');
const { blockOps } = await import('@weave/store/ops');
const { cellValue, databaseFromGrid, parseNumber, renameColumn, copyDatabase, relationIds } = await import('@weave/core/database');
const { htmlToBlocks } = await import('@weave/core/markdown');
const { isModeSwitch, wantsDocUndo } = await import('../src/editor/keys');
const { readCopiedElements, writeCopiedElements, ELEMENTS_MIME } = await import('../src/edgeless/Edgeless');

const note = (docId: string) => useStore.getState().docs[docId].elements.find((e): e is NoteElement => e.type === 'note')!;

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
});

describe('#7 undo restores content, not how the doc is viewed or filed', () => {
  it('keeps the current mode, favorite, full width and trash state', () => {
    const s = useStore.getState();
    const id = s.createDoc({ title: 'v0' });
    historyBoundary(id);
    s.updateDoc(id, (d) => void (d.title = 'v1'));
    s.updateDoc(id, (d) => Object.assign(d, { mode: 'edgeless', favorite: true, fullWidth: true }), { history: false });
    s.trashDoc(id);
    expect(useStore.getState().undo(id)).toBe(true);
    const d = useStore.getState().docs[id];
    expect(d.title).toBe('v0');
    expect(d).toMatchObject({ mode: 'edgeless', favorite: true, fullWidth: true, trashed: true });
  });
});

describe('#8 ⌥S and #9 ⌘Z in text fields', () => {
  const key = (o: Partial<KeyboardEvent>) => ({ altKey: true, ctrlKey: false, metaKey: false, code: 'KeyS', key: 's', target: document.body, ...o }) as KeyboardEvent;
  it('⌥S switches modes outside text fields, and in them only when it would type a plain s', () => {
    const rich = document.createElement('div');
    rich.setAttribute('contenteditable', 'true'); // jsdom doesn't implement the contentEditable property
    document.body.appendChild(rich);
    expect(isModeSwitch(key({ key: 'ß' }))).toBe(true); // nothing to type into
    expect(isModeSwitch(key({ key: 'ß', target: rich }))).toBe(false); // Mac: types ß
    expect(isModeSwitch(key({ key: 's', target: rich }))).toBe(true); // Windows / Linux Alt+S
    expect(isModeSwitch(key({ ctrlKey: true, key: 'ś' }))).toBe(false); // AltGr+S (Polish)
    rich.remove();
  });
  it('⌘Z undoes the doc only in fields that hold doc content', () => {
    const comment = document.createElement('textarea');
    const title = document.createElement('textarea');
    title.setAttribute('data-editable', '');
    const cell = document.createElement('input');
    cell.className = 'db-input';
    const search = document.createElement('input');
    expect(wantsDocUndo(comment)).toBe(false);
    expect(wantsDocUndo(search)).toBe(false);
    expect(wantsDocUndo(title)).toBe(true);
    expect(wantsDocUndo(cell)).toBe(true);
    expect(wantsDocUndo(document.body)).toBe(true);
  });
});

describe('#10 copies of databases are independent', () => {
  function dbWithRowDoc(): Block {
    const db = databaseFromGrid([['Title'], ['Alpha'], ['Beta']]);
    db.rows[0].docId = 'row-doc';
    return newBlock('database', '', { db });
  }
  it('duplicating a doc gives its rows new ids and no shared row docs', () => {
    const s = useStore.getState();
    const id = s.createDoc({ blocks: [dbWithRowDoc()] });
    const copy = s.duplicateDoc(id)!;
    const a = note(id).blocks[0].db!;
    const b = note(copy).blocks[0].db!;
    expect(a.rows[0].docId).toBe('row-doc');
    expect(b.rows.every((r) => !r.docId)).toBe(true);
    expect(b.rows.map((r) => r.id).some((x) => a.rows.some((r) => r.id === x))).toBe(false);
    expect(b.rows.map((r) => r.cells[b.columns[0].id])).toEqual(['Alpha', 'Beta']);
  });
  it('duplicating a block does the same', () => {
    const s = useStore.getState();
    const block = dbWithRowDoc();
    const id = s.createDoc({ blocks: [block] });
    blockOps(id, note(id).id).duplicate(block.id);
    const [a, b] = note(id).blocks;
    expect(b.id).not.toBe(a.id);
    expect(b.db!.rows.every((r) => !r.docId)).toBe(true);
  });
  it('two-way relations become one-way in the copy, keeping the links shown at copy time', () => {
    const s = useStore.getState();
    const target = databaseFromGrid([['Title'], ['T1']]);
    const source = databaseFromGrid([['Title'], ['S1']]);
    const tBlock = newBlock('database', '', { db: target });
    const sBlock = newBlock('database', '', { db: source });
    const id = s.createDoc({ blocks: [tBlock, sBlock] });
    const rel = { id: 'rel', name: 'Links', type: 'relation' as const, relation: { db: { docId: id, blockId: tBlock.id }, pair: 'rev' } };
    const rev = { id: 'rev', name: 'Back', type: 'relation' as const, relation: { db: { docId: id, blockId: sBlock.id }, reverseOf: 'rel' } };
    s.updateDoc(id, (d) => {
      const [t, so] = (d.elements[0] as NoteElement).blocks;
      so.db!.columns.push(rel);
      so.db!.rows[0].cells.rel = [t.db!.rows[0].id];
      t.db!.columns.push(rev);
    });
    const [t] = note(id).blocks;
    expect(relationIds(t.db!.rows[0], t.db!.columns[1])).toEqual([source.rows[0].id]);
    const copy: Database = copyDatabase(t.db!);
    expect(copy.columns[1].relation).toEqual({ db: { docId: id, blockId: sBlock.id } });
    expect(copy.rows[0].cells.rev).toEqual([source.rows[0].id]);
  });
});

describe('#11 renaming a column keeps formulas working', () => {
  it('rewrites prop() references to the old name, any case or quote style', () => {
    const db = databaseFromGrid([['Title', 'Points'], ['a', '3']]);
    const pts = db.columns[1];
    db.columns.push({ id: 'f1', name: 'Double', type: 'formula', formula: 'prop("Points") * 2' });
    db.columns.push({ id: 'f2', name: 'Label', type: 'formula', formula: "concat(prop('points'), prop(“Title”))" });
    renameColumn(db, pts.id, 'Story "pts"');
    expect(db.columns[1].name).toBe('Story "pts"');
    expect(db.columns[2].formula).toBe('prop("Story \\"pts\\"") * 2');
    expect(db.columns[3].formula).toBe('concat(prop("Story \\"pts\\""), prop(“Title”))');
    expect(cellValue(db, db.rows[0], db.columns[2])).toEqual({ value: 6 });
  });
});

describe('#12 canvas copy goes through the real clipboard', () => {
  class FakeData {
    store = new Map<string, string>();
    setData(t: string, v: string) {
      this.store.set(t, v);
    }
    getData(t: string) {
      return this.store.get(t) ?? '';
    }
  }
  it('pastes elements only while the clipboard still holds them', () => {
    const data = new FakeData() as unknown as DataTransfer;
    const shape = { id: 's', type: 'shape', x: 0, y: 0, w: 10, h: 10, shape: 'rect', fill: '', stroke: '', strokeWidth: 1, text: 'Idea', textColor: '', fontSize: 12 } as SurfaceElement;
    writeCopiedElements(data, [shape]);
    expect(data.getData('text/plain')).toBe('Idea');
    expect(readCopiedElements(data).map((e) => e.id)).toEqual(['s']);
    // something else copied since: no stale canvas elements
    const other = new FakeData() as unknown as DataTransfer;
    other.setData('text/plain', 'https://example.com');
    expect(readCopiedElements(other)).toEqual([]);
    const junk = new FakeData() as unknown as DataTransfer;
    junk.setData(ELEMENTS_MIME, '{not json');
    expect(readCopiedElements(junk)).toEqual([]);
  });
});

describe('#13 canvas images are stored files', () => {
  it('keeps the bytes of a canvas image referenced', () => {
    const s = useStore.getState();
    const file = { id: 'img-file', name: 'p.png', type: 'image/png', size: 1, addedAt: 1 };
    const id = s.createDoc({});
    s.updateDoc(id, (d) => void d.elements.push({ id: 'i', type: 'image', x: 0, y: 0, w: 1, h: 1, src: '', file }));
    expect(referencedFileIds().has('img-file')).toBe(true);
  });
});

describe('#14 CSV numbers', () => {
  it('reads US and European formats', () => {
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('1.234,5')).toBe(1234.5);
    expect(parseNumber('-42')).toBe(-42);
    expect(parseNumber('1,500')).toBe(1500);
    expect(parseNumber('007')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
  it('keeps decimal commas and leading zeros on import', () => {
    const db = databaseFromGrid([
      ['Item', 'Price', 'Zip'],
      ['Tea', '1,5', '02134'],
      ['Cake', '12,25', '10001'],
    ]);
    const [, price, zip] = db.columns;
    expect(price.type).toBe('number');
    expect(db.rows.map((r) => r.cells[price.id])).toEqual([1.5, 12.25]);
    expect(zip.type).not.toBe('number');
    expect(db.rows[0].cells[zip.id]).toBe('02134');
  });
});

describe('#15 pasting rich HTML', () => {
  it('keeps structure and inline formatting', () => {
    const blocks = htmlToBlocks(
      '<h2>Plan</h2><p>Ship <b>soon</b>, see <a href="https://x.com">x</a></p><ul><li>one<ul><li>nested</li></ul></li><li><input type="checkbox" checked>done</li></ul><blockquote>Wise</blockquote><pre>code()\n</pre><hr><table><tr><td>a</td><td><i>b</i></td></tr></table>',
    )!;
    expect(blocks.map((b) => [b.type, b.indent ?? 0])).toEqual([
      ['h2', 0], ['paragraph', 0], ['bulleted', 0], ['bulleted', 1], ['todo', 0], ['quote', 0], ['code', 0], ['divider', 0], ['table', 0],
    ]);
    expect(blocks[1].text).toBe('Ship <b>soon</b>, see <a href="https://x.com">x</a>');
    expect(blocks[4].checked).toBe(true);
    expect(blocks[6].text).toBe('code()');
    expect(blocks[8].rows).toEqual([['a', '<i>b</i>']]);
  });
  it('reads Google Docs styling and ignores its non-bold wrapper', () => {
    const blocks = htmlToBlocks(
      '<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:700">Bold</span> and <span style="font-style:italic">it</span></p><p>Second</p></b>',
    )!;
    expect(blocks.map((b) => b.text)).toEqual(['<b>Bold</b> and <i>it</i>', 'Second']);
  });
  it('leaves unformatted HTML (code editors) to the Markdown path', () => {
    expect(htmlToBlocks('<div><span style="color:#f00"># Title</span></div><div><span>- item</span></div>')).toBeNull();
  });
  it('drops scripts and unsafe links', () => {
    const [b] = htmlToBlocks('<p><b>x</b><script>alert(1)</script><a href="javascript:alert(1)">y</a></p>')!;
    expect(b.text).toBe('<b>x</b><a>y</a>');
  });
});
