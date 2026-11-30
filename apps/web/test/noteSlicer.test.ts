import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { NoteElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { useStore, newBlock, newNote } = await import('@weave/store/store');
const { Edgeless } = await import('../src/edgeless/Edgeless');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
document.elementsFromPoint ??= () => [];
Element.prototype.scrollIntoView ??= () => {};

let root: Root;
let host: HTMLDivElement;
let docId: string;
let noteId: string;
const notes = () => useStore.getState().docs[docId].elements.filter((e): e is NoteElement => e.type === 'note');

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  const note = newNote([newBlock('paragraph', 'one'), newBlock('paragraph', 'two'), newBlock('paragraph', 'three')], {
    x: 0,
    y: 0,
    w: 300,
    h: 120,
    inPage: true,
    background: 'var(--note-white)',
  });
  noteId = note.id;
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [note];
    d.viewport = { x: 0, y: 0, zoom: 1 };
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(Edgeless, { docId }))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const click = (el: Element, init: MouseEventInit = {}) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ...init }));
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
  });

describe('notes on the canvas', () => {
  it('styles: shadow, border and corners', async () => {
    await act(async () => useStore.getState().updateDoc(docId, (d) => Object.assign(d.elements[0], { shadow: 'paper', border: 'dash', radius: 24 })));
    const el = host.querySelector<HTMLElement>('.el-note')!;
    expect(el.className).toContain('note-shadow-paper');
    expect(el.className).toContain('note-border-dash');
    expect(el.style.borderRadius).toBe('24px');
  });

  it('the slicer splits a note between blocks, the rest following it in page order', async () => {
    await click(host.querySelector(`[data-el-id="${noteId}"]`)!);
    await click(host.querySelector('[title="Split the note (pick where)"]')!);
    const cuts = host.querySelectorAll('.note-cut');
    expect(cuts.length).toBe(2);
    await act(async () => (cuts[1] as HTMLElement).click()); // before "three"
    const [a, b] = notes();
    expect(a.blocks.map((x) => x.text)).toEqual(['one', 'two']);
    expect(b.blocks.map((x) => x.text)).toEqual(['three']);
    expect(b).toMatchObject({ x: 0, w: 300, inPage: true });
    expect(b.y).toBeGreaterThan(a.y);
    expect(host.querySelector('.note-cut')).toBeNull();
  });
});
