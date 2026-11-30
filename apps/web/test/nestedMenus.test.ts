import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { ShapeElement } from '@weave/model/types';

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

let root: Root;
let host: HTMLDivElement;
let docId: string;
const shape = () => useStore.getState().docs[docId].elements[0] as ShapeElement;
/** A real click: pointerdown (which popovers listen for), then click. */
const click = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
const wait = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));

beforeEach(async () => {
  useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
  useStore.getState().createWorkspace('W');
  docId = useStore.getState().createDoc({ mode: 'edgeless' });
  useStore.getState().updateDoc(docId, (d) => {
    d.elements = [
      {
        id: 's',
        type: 'shape',
        shape: 'triangle',
        x: 0,
        y: 0,
        w: 200,
        h: 150,
        fill: 'var(--c-yellow)',
        stroke: 'var(--c-yellow)',
        strokeWidth: 2,
        text: 'Hi',
        textColor: 'var(--c-ink)',
        fontSize: 18,
      },
    ];
    d.viewport = { x: 0, y: 0, zoom: 1 };
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(Edgeless, { docId }))));
  await act(async () => {
    host.querySelector('[data-el-id="s"]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

const openText = async () => {
  await click(host.querySelector('.element-toolbar [title="Text"]')!);
  await wait(); // the popover starts listening for outside clicks a moment after opening
};
const menuItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.menu-item')].find((b) => b.textContent?.includes(label))!;

describe('menus inside menus (a shape’s text style)', () => {
  it('picks a font and a weight from the menus inside the Text menu', async () => {
    await openText();
    await click(document.querySelector('.text-style-menu [title="Font"]')!);
    await wait();
    await click(menuItem('Serif'));
    expect(shape().font).toBe('serif');
    expect(document.querySelector('.text-style-menu')).not.toBeNull(); // the Text menu stays open
    await click(document.querySelector('.text-style-menu [title="Weight"]')!);
    await wait();
    await click(menuItem('Bold'));
    expect(shape().weight).toBe(700);
  });

  it('picks the text colour, and italic and alignment still work', async () => {
    await openText();
    await click(document.querySelector('.text-style-menu [title="Text color"]')!);
    await wait();
    await click(document.querySelector('.color-menu [title*="red"]')!);
    expect(shape().textColor).toBe('var(--c-red)');
    await click(document.querySelector('.text-style-menu [title="Italic"]')!);
    expect(shape().italic).toBe(true);
    await click(document.querySelector('.text-style-menu [title="Left"]')!);
    expect(shape().align).toBe('left');
  });

  it('Escape closes only the top menu; a click outside closes both', async () => {
    await openText();
    await click(document.querySelector('.text-style-menu [title="Font"]')!);
    await wait();
    expect(document.querySelectorAll('.popover').length).toBe(2);
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.querySelectorAll('.popover').length).toBe(1);
    await act(async () => void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })));
    expect(document.querySelectorAll('.popover').length).toBe(0);
  });
});
