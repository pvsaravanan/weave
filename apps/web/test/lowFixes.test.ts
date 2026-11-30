import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock, newNote, beginGesture, endGesture } = await import('@weave/store/store');
const { elementOps, pageNotes } = await import('@weave/store/ops');
const { turnInto } = await import('../src/editor/commands');
const { useEscapeToClose } = await import('../src/components/ui');
const { toCsv } = await import('@weave/core/csv');
const { docToMd } = await import('@weave/core/markdown');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
});

describe('#16 turning a ticked to-do into something else', () => {
  it('drops the tick (no struck-through paragraph)', () => {
    const s = useStore.getState();
    const todo = newBlock('todo', 'Done thing', { checked: true });
    const id = s.createDoc({ blocks: [todo] });
    const noteId = useStore.getState().docs[id].elements[0].id;
    turnInto({ docId: id, noteId, blockId: todo.id, el: null }, 'paragraph');
    const b = (useStore.getState().docs[id].elements[0] as NoteElement).blocks[0];
    expect(b.type).toBe('paragraph');
    expect(b.checked).toBeUndefined();
  });
});

describe('#17 z-order and page order are independent', () => {
  it('bringing a note to the front keeps its place in the page', () => {
    const s = useStore.getState();
    const a = newNote([newBlock('paragraph', 'A')]);
    const b = newNote([newBlock('paragraph', 'B')]);
    const id = s.createDoc({ elements: [a, b] });
    elementOps(id).reorder([a.id], 'front');
    const d = useStore.getState().docs[id];
    expect(d.elements.map((e) => e.id)).toEqual([b.id, a.id]); // A is on top on the canvas…
    expect(pageNotes(d).map((n) => n.id)).toEqual([a.id, b.id]); // …and still first in the page
    expect(docToMd(d).indexOf('A')).toBeLessThan(docToMd(d).indexOf('B'));
    // notes added later go after the pinned ones
    const c = newNote([newBlock('paragraph', 'C')]);
    useStore.getState().updateDoc(id, (x) => void x.elements.unshift(c));
    expect(pageNotes(useStore.getState().docs[id]).map((n) => n.id)).toEqual([a.id, b.id, c.id]);
  });
  it('a duplicated doc keeps the page order', () => {
    const s = useStore.getState();
    const a = newNote([newBlock('paragraph', 'A')]);
    const b = newNote([newBlock('paragraph', 'B')]);
    const id = s.createDoc({ elements: [a, b] });
    elementOps(id).reorder([a.id], 'front');
    const copy = useStore.getState().duplicateDoc(id)!;
    const texts = pageNotes(useStore.getState().docs[copy]).map((n) => n.blocks[0].text);
    expect(texts).toEqual(['A', 'B']);
  });
});

describe('#20 Escape closes only the topmost dialog', () => {
  it('a confirm over Settings closes alone', async () => {
    const closed: string[] = [];
    const Layer = ({ name }: { name: string }) => {
      useEscapeToClose(() => closed.push(name));
      return null;
    };
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(createElement('div', null, createElement(Layer, { name: 'settings' }), createElement(Layer, { name: 'confirm' }))));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toEqual(['confirm']);
    await act(async () => root.render(createElement(Layer, { name: 'settings' })));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toEqual(['confirm', 'settings']);
    await act(async () => root.unmount());
  });
});

describe('#22 a long canvas gesture is one undo step', () => {
  afterEach(() => vi.useRealTimers());
  it('keeps merging edits until the gesture ends, however long it takes', () => {
    // undo steps are timed with Date.now(): fake only the clock
    vi.useFakeTimers({ toFake: ['Date'] });
    const s = useStore.getState();
    const id = s.createDoc({});
    s.updateDoc(id, (d) => void d.elements.push({ id: 'r', type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '', stroke: '', strokeWidth: 1, text: '', textColor: '', fontSize: 12 }));
    beginGesture(id);
    for (let i = 1; i <= 10; i++) {
      vi.setSystemTime(Date.now() + 800); // 8 s in total: well past the usual 2 s step limit
      useStore.getState().updateDoc(id, (d) => void (d.elements.find((e) => e.id === 'r')!.x = i * 10));
    }
    endGesture(id);
    const x = () => useStore.getState().docs[id].elements.find((e) => e.id === 'r')!.x;
    expect(x()).toBe(100);
    useStore.getState().undo(id);
    expect(x()).toBe(0); // the whole drag undone at once
  });
});

describe('#25 CSV export', () => {
  it('neutralises cells a spreadsheet would run as formulas, but not numbers', () => {
    const csv = toCsv([['=HYPERLINK("x")', '+1+1', '@SUM(A1)', '-5', '-2.5', '-x', 'plain']]);
    expect(csv).toBe(`"'=HYPERLINK(""x"")",'+1+1,'@SUM(A1),-5,-2.5,'-x,plain\r\n`);
  });
});
