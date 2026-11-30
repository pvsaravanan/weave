import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { Block, NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, newBlock } = await import('@weave/store/store');
const { NoteEditor } = await import('../src/editor/NoteEditor');
const { useBlockSelection, useBlockSelectionKeys, selectBlocks } = await import('../src/editor/blockSelection');
const { canCopyToDoc, copyDraggedToDoc } = await import('../src/editor/blockDrag');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout or Web Animations: give every block row a 30px-high box, in order
Element.prototype.getAnimations ??= () => [];
Element.prototype.animate ??= (() => ({ cancel() {} })) as unknown as Element['animate'];
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
const ROW = 30;
const layout = () =>
  document.querySelectorAll<HTMLElement>('.note-editor > .block[data-block-id]').forEach((el, i) => {
    el.getBoundingClientRect = () =>
      ({ top: i * ROW, bottom: (i + 1) * ROW, left: 0, right: 600, width: 600, height: ROW, x: 0, y: i * ROW, toJSON() {} }) as DOMRect;
  });

let root: Root;
let host: HTMLDivElement;
let docId: string;
let noteId: string;
const blocks = () => (useStore.getState().docs[docId].elements[0] as NoteElement).blocks;
const order = () =>
  blocks()
    .map((b) => `${'>'.repeat(b.indent ?? 0)}${b.text}`)
    .join(' ');
const make = (text: string, extra: Partial<Block> = {}) => ({ ...newBlock('paragraph', text), ...extra });

function Harness() {
  useBlockSelectionKeys();
  return createElement(NoteEditor, { docId, noteId });
}
const render = async () => {
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(Harness))));
  layout();
};

/** A DataTransfer stand-in (jsdom has none). */
function transfer() {
  const data = new Map<string, string>();
  return {
    get types() {
      return [...data.keys()];
    },
    setData: (k: string, v: string) => void data.set(k, v),
    getData: (k: string) => data.get(k) ?? '',
    setDragImage: vi.fn(),
    effectAllowed: 'all',
    dropEffect: 'none',
    files: [] as File[],
  };
}
const fire = (el: Element, type: string, dt: ReturnType<typeof transfer>, x = 10, y = 0) =>
  act(async () => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(ev, 'dataTransfer', { value: dt });
    el.dispatchEvent(ev);
  });
const handle = (text: string) => {
  const id = blocks().find((b) => b.text === text)!.id;
  return document.querySelector(`.block[data-block-id="${id}"] .drag-handle`)!;
};
const note = () => document.querySelector('.note-editor')!;

/** Drag the block `text` by its handle and drop at y (x for nesting). */
async function drag(text: string, y: number, x = 10) {
  const dt = transfer();
  await fire(handle(text), 'dragstart', dt);
  await fire(note(), 'dragover', dt, x, y);
  const line = document.querySelector<HTMLElement>('.block-drop-line');
  await fire(note(), 'drop', dt, x, y);
  await fire(handle(text), 'dragend', dt);
  return line;
}

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ title: 'Here', blocks: [make('a'), make('b'), make('c', { indent: 1 }), make('d')] });
  noteId = useStore.getState().docs[docId].elements[0].id;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount());
  useBlockSelection.setState({ docId: null, noteId: null, ids: [], anchor: null, focus: null });
  document.body.innerHTML = '';
});

describe('dragging blocks', () => {
  it('moves a block with its children, showing one drop line', async () => {
    // rows: a 0–30, b 30–60, c 60–90, d 90–120; drop below d
    const line = await drag('b', 110);
    expect(line).not.toBeNull();
    expect(order()).toBe('a d b >c');
    expect(document.querySelector('.block-drop-line')).toBeNull(); // gone after the drop
  });

  it('shows no line and changes nothing when dropped where it started', async () => {
    const before = order();
    const line = await drag('b', 25); // bottom half of a: right where b already is
    expect(line).toBeNull();
    expect(order()).toBe(before);
    expect(useStore.getState().undo(docId)).toBe(false);
  });

  it('keeps the line in the gaps between blocks (nearest row), with no flicker', async () => {
    const dt = transfer();
    await fire(handle('d'), 'dragstart', dt);
    await fire(note(), 'dragover', dt, 10, 5);
    const first = document.querySelector<HTMLElement>('.block-drop-line')!;
    // the pointer moves onto the note's own padding (not over a row): the line stays
    await fire(note(), 'dragover', dt, 10, 2);
    expect(document.querySelector('.block-drop-line')).toBe(first);
    await fire(handle('d'), 'dragend', dt);
  });

  it('nests list items inside a list item when dropped towards its right', async () => {
    useStore.getState().updateDoc(docId, (d) => {
      const n = d.elements[0] as NoteElement;
      n.blocks = [make('x', { type: 'bulleted' }), make('y', { type: 'bulleted' }), make('z')];
    });
    await render();
    await drag('y', 25, 200); // bottom half of x, far right
    expect(blocks().map((b) => [b.text, b.indent ?? 0])).toEqual([
      ['x', 0],
      ['y', 1],
      ['z', 0],
    ]);
  });

  it('drags every selected block together', async () => {
    const ids = blocks().map((b) => b.id);
    selectBlocks(docId, noteId, [ids[0], ids[3]]); // a and d
    await render();
    await drag('a', 85); // below c
    expect(order()).toBe('b >c >a >d');
  });

  it('copies the dragged blocks, with new ids, into another doc', async () => {
    const other = useStore.getState().createDoc({ title: 'Other' });
    const dt = transfer();
    await fire(handle('b'), 'dragstart', dt);
    expect(canCopyToDoc(docId)).toBe(false);
    expect(canCopyToDoc(other)).toBe(true);
    expect(copyDraggedToDoc(other)).toBe(1);
    await fire(handle('b'), 'dragend', dt);
    const copied = (useStore.getState().docs[other].elements[0] as NoteElement).blocks;
    expect(copied.map((b) => [b.text, b.indent ?? 0])).toEqual([
      ['b', 0],
      ['c', 1],
    ]);
    expect(copied.some((b) => blocks().some((o) => o.id === b.id))).toBe(false);
    expect(order()).toBe('a b >c d'); // the original stays
  });
});

describe('selecting blocks and moving them with the keyboard', () => {
  const key = (k: string, mods: KeyboardEventInit = {}) =>
    act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods })));

  it('Shift-click on handles selects a run; ⌘-click adds or removes one', async () => {
    await act(async () => (handle('a') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })));
    await act(async () => (handle('d') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })));
    expect(useBlockSelection.getState().ids.length).toBe(4);
    expect(document.querySelectorAll('.block-selected').length).toBe(4);
    await act(async () => (handle('b') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })));
    expect(useBlockSelection.getState().ids.length).toBe(3);
  });

  it('⌘⇧↓ / ⌘⌥↑ move the selected blocks past whole siblings; Backspace deletes them', async () => {
    selectBlocks(docId, noteId, [blocks()[0].id]);
    await key('ArrowDown', { metaKey: true, shiftKey: true });
    expect(order()).toBe('b >c a d');
    await key('ArrowUp', { metaKey: true, altKey: true });
    expect(order()).toBe('a b >c d');
    await key('ArrowDown', { shiftKey: true }); // extend to b
    expect(useBlockSelection.getState().ids.length).toBe(2);
    await key('Backspace');
    expect(order()).toBe('>c d');
  });

  it('⌘⇧↑ in a text block moves that block', async () => {
    const el = document.querySelector<HTMLElement>(`.block[data-block-id="${blocks()[3].id}"] [data-editable]`)!;
    await act(
      async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', metaKey: true, shiftKey: true, bubbles: true, cancelable: true })),
    );
    expect(order()).toBe('a d b >c');
  });

  it('the block menu marks the current type and moves the block with its children', async () => {
    await act(async () => (handle('b') as HTMLElement).click());
    const menu = document.querySelector('.block-menu')!;
    const current = menu.querySelector('[aria-checked="true"]')!;
    expect(current.textContent).toContain('Text');
    const moveDown = [...menu.querySelectorAll<HTMLButtonElement>('.inline-menu-item')].find((x) => x.textContent?.includes('Move down'))!;
    await act(async () => moveDown.click());
    expect(order()).toBe('a d b >c');
    expect(document.querySelector('.block-menu')).toBeNull();
  });

  it('Escape in a block selects it', async () => {
    const el = document.querySelector<HTMLElement>(`.block[data-block-id="${blocks()[1].id}"] [data-editable]`)!;
    await act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
    expect(useBlockSelection.getState().ids).toEqual([blocks()[1].id]);
  });
});
