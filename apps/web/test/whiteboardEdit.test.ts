import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { ShapeElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { useStore } = await import('@weave/store/store');
const { Edgeless } = await import('../src/edgeless/Edgeless');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;
document.elementsFromPoint ??= () => [];
// jsdom has no layout: give the canvas a screen-sized box so nearby elements count for snapping
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const els = () => useStore.getState().docs[docId].elements;
const get = (id: string) => els().find((e) => e.id === id)!;
const shape = (id: string, x: number, y: number): ShapeElement => ({
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  w: 100,
  h: 100,
  fill: 'var(--f-blue)',
  stroke: 'var(--c-blue)',
  strokeWidth: 2,
  text: '',
  textColor: 'var(--c-ink)',
  fontSize: 18,
});

const pointer = (target: EventTarget, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  act(async () => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })));
const elDom = (id: string) => host.querySelector(`[data-el-id="${id}"]`)!;
/** Press on an element, drag by (dx, dy), release. */
async function drag(target: Element, x: number, y: number, dx: number, dy: number, init: PointerEventInit = {}) {
  await pointer(target, 'pointerdown', x, y, init);
  await pointer(window, 'pointermove', x + dx, y + dy, init);
  await pointer(window, 'pointerup', x + dx, y + dy, init);
}
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [shape('a', 0, 0), shape('b', 400, 0), shape('c', 0, 600)];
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

describe('whiteboard editing', () => {
  it('moves a shape, snapping it into line with a neighbour (⌘ moves freely)', async () => {
    await drag(elDom('c'), 50, 650, 404, 3); // c lands near b's column: x 404 → 400
    expect([get('c').x, get('c').y]).toEqual([400, 603]);
    await drag(elDom('c'), 450, 650, 3, 0, { metaKey: true });
    expect(get('c').x).toBe(403);
  });

  it('groups with ⌘G: a click picks the group, the members move together; ⌘⇧G ungroups', async () => {
    await pointer(elDom('a'), 'pointerdown', 10, 10);
    await pointer(window, 'pointerup', 10, 10);
    await pointer(elDom('b'), 'pointerdown', 410, 10, { shiftKey: true });
    await pointer(window, 'pointerup', 410, 10);
    await key('g', { metaKey: true });
    const g = els().find((e) => e.type === 'group')!;
    expect(g).toBeTruthy();
    expect([get('a').groupId, get('b').groupId]).toEqual([g.id, g.id]);
    expect(host.querySelector('.group-outline')!.textContent).toBe('Group 1');
    await drag(elDom('a'), 10, 10, 30, 200, { metaKey: true });
    expect([get('a').x, get('a').y, get('b').x, get('b').y]).toEqual([30, 200, 430, 200]);
    await key('g', { metaKey: true, shiftKey: true });
    expect(els().some((e) => e.type === 'group')).toBe(false);
    expect(get('a').groupId).toBeUndefined();
  });

  it('locked shapes stay put and can’t be deleted', async () => {
    await act(async () => useStore.getState().updateDoc(docId, (d) => void ((d.elements[0] as SurfaceElement).locked = true)));
    await drag(elDom('a'), 10, 10, 100, 100);
    expect([get('a').x, get('a').y]).toEqual([0, 0]);
    expect(host.querySelector('.selection-box.locked')).not.toBeNull();
    await key('Backspace');
    expect(els().some((e) => e.id === 'a')).toBe(true);
  });

  it('⌥-drag leaves the original and drags a copy', async () => {
    await drag(elDom('a'), 10, 10, 200, 300, { altKey: true, metaKey: true });
    expect(els().length).toBe(4);
    expect([get('a').x, get('a').y]).toEqual([0, 0]);
    const copy = els()[3];
    expect([copy.x, copy.y]).toEqual([200, 300]);
  });

  it('rotates with the handle, in 15° steps with Shift', async () => {
    await pointer(elDom('a'), 'pointerdown', 10, 10);
    await pointer(window, 'pointerup', 10, 10);
    const handle = host.querySelector('[data-rotate]')!;
    // centre (50, 50); start straight above, move to the right of the centre: a quarter turn
    await pointer(handle, 'pointerdown', 50, -20);
    await pointer(window, 'pointermove', 130, 47, { shiftKey: true });
    await pointer(window, 'pointerup', 130, 47);
    expect(get('a').rotate).toBe(90);
    expect((elDom('a') as HTMLElement).style.transform).toBe('rotate(90deg)');
  });

  it('quick-connect adds a matching shape in that direction, joined by an elbowed arrow', async () => {
    await pointer(elDom('a'), 'pointerdown', 10, 10);
    await pointer(window, 'pointerup', 10, 10);
    await act(async () => host.querySelector<HTMLButtonElement>('.quick-connect.bottom')!.click());
    const added = els()[3];
    const link = els()[4];
    expect(added).toMatchObject({ type: 'shape', x: 0, y: 190, w: 100, h: 100, text: '' });
    expect(link).toMatchObject({ type: 'connector', mode: 'elbow', source: { id: 'a' }, target: { id: added.id } });
  });

  it('F wraps the selection in a frame underneath it', async () => {
    await pointer(elDom('a'), 'pointerdown', 10, 10);
    await pointer(window, 'pointerup', 10, 10);
    await pointer(elDom('b'), 'pointerdown', 410, 10, { shiftKey: true });
    await pointer(window, 'pointerup', 410, 10);
    await key('f');
    expect(els()[0]).toMatchObject({ type: 'frame', x: -40, y: -40, w: 580, h: 180 });
  });

  it('rotates a multi-selection about its centre: shapes turn, their centres swing round', async () => {
    await pointer(elDom('a'), 'pointerdown', 10, 10);
    await pointer(window, 'pointerup', 10, 10);
    await pointer(elDom('b'), 'pointerdown', 410, 10, { shiftKey: true });
    await pointer(window, 'pointerup', 410, 10);
    // a (0–100) and b (400–500), y 0–100: centre (250, 50); a quarter turn clockwise
    const handle = host.querySelector('[data-rotate]')!;
    await pointer(handle, 'pointerdown', 250, -100);
    await pointer(window, 'pointermove', 400, 47, { shiftKey: true });
    await pointer(window, 'pointerup', 400, 47);
    expect([get('a').rotate, get('b').rotate]).toEqual([90, 90]);
    // a's centre (50, 50) → (250, -150); b's (450, 50) → (250, 250)
    expect([get('a').x, get('a').y]).toEqual([200, -200]);
    expect([get('b').x, get('b').y]).toEqual([200, 200]);
  });

  it('shows equal-gap markers while a shape snaps between two neighbours', async () => {
    // a 0–100, b 400–500 on the same row; drag c from below into the middle (200 with equal gaps)
    await pointer(elDom('c'), 'pointerdown', 50, 650);
    await pointer(window, 'pointermove', 247, 50);
    expect(host.querySelectorAll('.gap-guide.x').length).toBe(2);
    await pointer(window, 'pointerup', 247, 50);
    expect(get('c').x).toBe(200);
    expect(host.querySelector('.gap-guide')).toBeNull();
  });
});
