import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { FrameElement } from '@weave/model/types';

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
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });

let root: Root;
let host: HTMLDivElement;
let docId: string;
const frames = () => useStore.getState().docs[docId].elements.filter((e): e is FrameElement => e.type === 'frame');
const frame = (id: string, x: number, title: string): FrameElement => ({ id, type: 'frame', x, y: 0, w: 400, h: 300, title, background: '' });
const pointer = (t: EventTarget, type: string, x: number, y: number) =>
  act(async () => void t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })));
const key = (k: string) => act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })));

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [frame('f1', 0, 'One'), frame('f2', 600, 'Two')];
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

describe('frames', () => {
  it('places a preset-sized frame with one click', async () => {
    await key('f');
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.sub-toolbar button')].find((b) => b.textContent === '16:9')!.click());
    await pointer(host.querySelector('.edgeless')!, 'pointerdown', 500, 1000);
    const f = frames()[0];
    expect([f.w, f.h, f.x, f.y]).toEqual([960, 540, 20, 730]);
  });

  it('renames a frame on the canvas with a double-click on its title', async () => {
    const title = host.querySelector('[data-el-id="f1"].frame-title')!;
    await pointer(title, 'pointerdown', 5, -10);
    await pointer(window, 'pointerup', 5, -10);
    await pointer(title, 'pointerdown', 5, -10);
    const input = host.querySelector<HTMLInputElement>('input.frame-title')!;
    expect(input.value).toBe('One');
    await act(async () => {
      input.value = 'Intro';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(frames()[0].title).toBe('Intro');
    expect(host.querySelector('input.frame-title')).toBeNull();
  });

  it('reorders frames for presenting', async () => {
    await act(async () => host.querySelector<HTMLButtonElement>('[title="Frames and presentation settings"]')!.click());
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Move Two earlier"]')!.click());
    expect(useStore.getState().docs[docId].frameOrder).toEqual(['f2', 'f1']);
    const names = [...document.querySelectorAll('.frame-order-name')].map((n) => n.textContent);
    expect(names).toEqual(['1Two', '2One']);
  });
});
