import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { MindmapElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { useStore } = await import('@weave/store/store');
const { Edgeless } = await import('../src/edgeless/Edgeless');
const { mindmapLayout } = await import('../src/edgeless/mindmapView');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
document.elementsFromPoint = () => [];
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const map = () => useStore.getState().docs[docId].elements[0] as MindmapElement;
const laid = (id: string) => mindmapLayout(map()).nodes.find((n) => n.id === id)!;
const pointer = (t: EventTarget, type: string, x: number, y: number, init: MouseEventInit = {}) =>
  act(async () => void t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })));
async function drag(target: Element, x: number, y: number, dx: number, dy: number) {
  await pointer(target, 'pointerdown', x, y);
  await pointer(window, 'pointermove', x + dx, y + dy);
  await pointer(window, 'pointerup', x + dx, y + dy);
}
const node = (id: string) => host.querySelector(`[data-mind-node="${id}"]`)!;

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [
      {
        id: 'mm',
        type: 'mindmap',
        x: 100,
        y: 100,
        w: 1,
        h: 1,
        style: 1,
        layout: 'right',
        root: {
          id: 'r',
          text: 'Project',
          children: [
            { id: 'g', text: 'Goals', children: [{ id: 'g1', text: 'Ship', children: [] }] },
            { id: 'p', text: 'People', children: [] },
          ],
        },
      },
    ];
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

describe('mind map topics by hand', () => {
  it('drags a topic (with its branch) anywhere; Tidy up puts it back', async () => {
    const g0 = laid('g');
    const g10 = laid('g1');
    await drag(node('g'), 300, 120, 60, -40);
    expect([laid('g').x - g0.x, laid('g').y - g0.y]).toEqual([60, -40]);
    expect([laid('g1').x - g10.x, laid('g1').y - g10.y]).toEqual([60, -40]); // its branch came along
    expect(map().root.children[0]).toMatchObject({ dx: 60, dy: -40 });
    await act(async () => host.querySelector<HTMLButtonElement>('.element-toolbar [title^="Put topics back"]')!.click());
    expect(map().root.children[0].dx).toBeUndefined();
  });

  it('resizes the picked topic from its handle, never below its text; double-click fits it again', async () => {
    await pointer(node('p'), 'pointerdown', 300, 200);
    await pointer(window, 'pointerup', 300, 200);
    const handle = host.querySelector('[data-mind-resize="p"]')!;
    const p0 = laid('p');
    await drag(handle, 400, 220, 80, 30);
    expect([laid('p').w, laid('p').h]).toEqual([p0.w + 80, p0.h + 30]);
    await drag(host.querySelector('[data-mind-resize="p"]')!, 400, 220, -500, -500);
    expect([laid('p').w, laid('p').h]).toEqual([p0.w, p0.h]); // not smaller than its text
    await pointer(host.querySelector('[data-mind-resize="p"]')!, 'pointerdown', 1, 1);
    await pointer(window, 'pointerup', 1, 1);
    await pointer(host.querySelector('[data-mind-resize="p"]')!, 'pointerdown', 1, 1);
    expect(map().root.children[1].w).toBeUndefined();
  });

  it('dropping a topic onto another still moves it there', async () => {
    document.elementsFromPoint = () => [node('p')];
    await drag(node('g'), 300, 120, 10, 80);
    document.elementsFromPoint = () => [];
    expect(map().root.children.map((c) => c.id)).toEqual(['p']);
    expect(map().root.children[0].children[0]).toMatchObject({ id: 'g' });
    expect(map().root.children[0].children[0].dx).toBeUndefined(); // back in the layout's place
  });

  it('scales the whole map from its corner handles', async () => {
    await pointer(node('r'), 'pointerdown', 120, 120);
    await pointer(window, 'pointerup', 120, 120);
    expect([...host.querySelectorAll('.selection-box .handle')].map((h) => h.getAttribute('data-handle'))).toEqual(['nw', 'ne', 'se', 'sw']);
    const before = host.querySelector<HTMLElement>('.el-mindmap')!;
    const w0 = parseFloat(before.style.width);
    await drag(host.querySelector('.handle.h-se')!, 500, 400, w0, 0); // twice as wide
    expect(map().scale).toBeCloseTo(2, 1);
    expect(host.querySelector<HTMLElement>('.mind-inner')!.style.transform).toMatch(/scale\(2/);
  });
});
