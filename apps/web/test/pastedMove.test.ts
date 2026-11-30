import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { useStore } = await import('@weave/store/store');
const { Edgeless, writeCopiedElements } = await import('../src/edgeless/Edgeless');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
document.elementsFromPoint ??= () => [];
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const els = () => useStore.getState().docs[docId].elements;
const pointer = (t: EventTarget, type: string, x: number, y: number, init: MouseEventInit = {}) =>
  act(async () => void t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })));
async function drag(target: Element, dx: number, dy: number) {
  await pointer(target, 'pointerdown', 100, 100, { metaKey: true });
  await pointer(window, 'pointermove', 100 + dx, 100 + dy, { metaKey: true });
  await pointer(window, 'pointerup', 100 + dx, 100 + dy);
}
/** Paste elements the way the browser does: a paste event carrying the clipboard. */
async function paste(list: SurfaceElement[]) {
  const data = new Map<string, string>();
  const clip = {
    setData: (k: string, v: string) => void data.set(k, v),
    getData: (k: string) => data.get(k) ?? '',
    files: [] as File[],
  } as unknown as DataTransfer;
  writeCopiedElements(clip, list);
  const ev = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'clipboardData', { value: clip });
  await act(async () => void window.dispatchEvent(ev));
}

const sticker: SurfaceElement = { id: 'st', type: 'sticker', sticker: 'star', x: 0, y: 0, w: 96, h: 96 };
const map: SurfaceElement = {
  id: 'mm',
  type: 'mindmap',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  style: 1,
  layout: 'right',
  root: { id: 'r', text: 'Centre', children: [{ id: 'a', text: 'A', children: [] }] },
};

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [];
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

describe('pasted stickers and mind maps move', () => {
  it('a pasted sticker', async () => {
    await paste([sticker]);
    const s = els().find((e) => e.type === 'sticker')!;
    await drag(host.querySelector(`[data-el-id="${s.id}"]`)!, 50, 40);
    const after = els().find((e) => e.id === s.id)!;
    expect([after.x - s.x, after.y - s.y]).toEqual([50, 40]);
  });

  it('a pasted mind map, dragged by its central topic', async () => {
    await paste([map]);
    const m = els().find((e) => e.type === 'mindmap')! as Extract<SurfaceElement, { type: 'mindmap' }>;
    await drag(host.querySelector(`[data-mind-node="${m.root.id}"]`)!, 50, 40);
    const after = els().find((e) => e.id === m.id)!;
    expect([after.x - m.x, after.y - m.y]).toEqual([50, 40]);
  });

  it('a pasted mind map, dragged by the grip', async () => {
    await paste([map]);
    const m = els().find((e) => e.type === 'mindmap')!;
    await drag(host.querySelector('.move-grip')!, 30, 20);
    const after = els().find((e) => e.id === m.id)!;
    expect([after.x - m.x, after.y - m.y]).toEqual([30, 20]);
  });

  it('pasting while a drawing tool is on switches to Select, so the pasted items can be grabbed', async () => {
    const key = (k: string) => act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })));
    for (const [tool, el] of [
      ['m', map],
      ['s', sticker],
    ] as const) {
      await key(tool); // the mind map tool, then the shape tool
      await paste([el]);
      const pasted = els().at(-1)!;
      expect(host.querySelector('.edgeless')!.className).toContain('tool-select');
      const target =
        pasted.type === 'mindmap' ? host.querySelector(`[data-mind-node="${pasted.root.id}"]`)! : host.querySelector(`[data-el-id="${pasted.id}"]`)!;
      const count = els().length;
      await drag(target, 20, 10);
      expect(els().length).toBe(count); // nothing new drawn
      const after = els().find((e) => e.id === pasted.id)!;
      expect([after.x - pasted.x, after.y - pasted.y]).toEqual([20, 10]);
    }
  });
});
