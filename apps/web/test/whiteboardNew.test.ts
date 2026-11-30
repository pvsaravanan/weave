import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { BrushElement, MindmapElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const pickFile = vi.fn();
vi.mock('../src/components/ui', async (orig) => ({
  ...(await orig<typeof import('../src/components/ui')>()),
  pickFile: (...args: unknown[]) => pickFile(...args),
}));
const { useStore } = await import('@weave/store/store');
const { Edgeless } = await import('../src/edgeless/Edgeless');
const { TEMPLATES } = await import('../src/edgeless/templates');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
let pointTargets: Element[] = [];
document.elementsFromPoint = () => pointTargets;
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const els = () => useStore.getState().docs[docId].elements;
const mapEl = () => els().find((e): e is MindmapElement => e.type === 'mindmap')!;
const canvas = () => host.querySelector('.edgeless')!;
const pointer = (t: EventTarget, type: string, x: number, y: number, init: MouseEventInit = {}) =>
  act(async () => void t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })));
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));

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
  pointTargets = [];
});

describe('mind maps', () => {
  it('M places a starter map; Tab adds a child, Enter a sibling, typing writes the topic', async () => {
    await key('m');
    await pointer(canvas(), 'pointerdown', 300, 300);
    const m = mapEl();
    expect(m.root.text).toBe('Central topic');
    expect(m.root.children.length).toBe(3);
    expect(host.querySelectorAll('.mind-node').length).toBe(4);
    // root picked: Tab adds a child and starts typing in it
    await key('Tab');
    expect(mapEl().root.children.length).toBe(4);
    expect(host.querySelector('.mind-node.editing')).not.toBeNull();
    await key('Escape'); // stop typing
    await key('Enter'); // a sibling of the new topic
    expect(mapEl().root.children.length).toBe(5);
    await key('Escape');
    await key('x'); // typing replaces the picked topic's text
    expect(mapEl().root.children[4].text).toBe('x');
  });

  it('drags a topic onto another to move it there, and collapses branches', async () => {
    await key('m');
    await pointer(canvas(), 'pointerdown', 300, 300);
    const [a, b] = mapEl().root.children;
    const nodeA = host.querySelector(`[data-mind-node="${a.id}"]`)!;
    const nodeB = host.querySelector(`[data-mind-node="${b.id}"]`)!;
    pointTargets = [nodeB];
    await pointer(nodeA, 'pointerdown', 500, 280);
    await pointer(window, 'pointermove', 520, 340);
    expect(nodeB.classList.contains('drop-target')).toBe(true);
    await pointer(window, 'pointerup', 520, 340);
    const moved = mapEl();
    expect(moved.root.children.map((c) => c.id)).toEqual([b.id, moved.root.children[1].id]);
    expect(moved.root.children[0].children[0].id).toBe(a.id);
    await act(async () => host.querySelector<HTMLButtonElement>(`[data-mind-node="${b.id}"] .mind-toggle`)!.click());
    expect(mapEl().root.children[0].collapsed).toBe(true);
    expect(host.querySelector(`[data-mind-node="${a.id}"]`)).toBeNull();
  });
});

describe('highlighter, stickers, templates', () => {
  it('⇧P draws a see-through highlighter stroke', async () => {
    await key('P', { shiftKey: true });
    await pointer(canvas(), 'pointerdown', 10, 10);
    await pointer(window, 'pointermove', 100, 20);
    await pointer(window, 'pointerup', 100, 20);
    const b = els().find((e): e is BrushElement => e.type === 'brush')!;
    expect(b.highlighter).toBe(true);
    expect(b.width).toBe(20);
    expect(host.querySelector('.highlighter-stroke')).not.toBeNull();
  });

  it('inserts a template and a sticker in the middle of the view', async () => {
    await act(async () => host.querySelector<HTMLButtonElement>('[title="Templates and stickers"]')!.click());
    const card = [...document.querySelectorAll<HTMLButtonElement>('.template-card')].find((c) => c.textContent?.includes('Kanban'))!;
    await act(async () => card.click());
    const frames = els().filter((e) => e.type === 'frame');
    expect(frames.map((f) => (f as Extract<SurfaceElement, { type: 'frame' }>).title)).toEqual(['To do', 'Doing', 'Done']);
    expect(els()[0].type).toBe('frame'); // frames go underneath
    await act(async () => host.querySelector<HTMLButtonElement>('[title="Templates and stickers"]')!.click());
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent === 'Stickers')!.click());
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Star"]')!.click());
    const s = els().find((e) => e.type === 'sticker')!;
    expect(s).toMatchObject({ sticker: 'star', x: 552, y: 352, w: 96 });
    expect(host.querySelector('.el-sticker svg')).not.toBeNull();
  });

  it('every template builds elements', () => {
    for (const t of TEMPLATES) expect(t.build().length).toBeGreaterThan(0);
  });

  it('imports a FreeMind file as a mind map, from the mind map tool', async () => {
    pickFile.mockResolvedValue({ name: 'trip.mm', text: async () => '<map><node TEXT="Trip"><node TEXT="Packing"/><node TEXT="Flights"/></node></map>' });
    await key('m');
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.sub-toolbar button')].find((b) => b.textContent?.includes('Import'))!.click());
    await act(async () => {});
    const m = mapEl();
    expect(m.root.text).toBe('Trip');
    expect(m.root.children.map((c) => c.text)).toEqual(['Packing', 'Flights']);
    expect(host.querySelectorAll('.mind-node').length).toBe(3);
  });
});
