import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { ZoomableDiagram, DIAGRAM_MIN_H, DIAGRAM_MAX_H } = await import('../src/editor/Block');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(ZoomableDiagram, { src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const img = () => host.querySelector('img')!;
const view = () => host.querySelector<HTMLElement>('.diagram-view')!;
const button = (label: string) => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
const fire = (target: EventTarget, type: string, x: number, y: number) =>
  act(async () => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })));

describe('Mermaid preview canvas', () => {
  it('drags the diagram freely, even at 100% where nothing overflows', async () => {
    expect(img().style.transform).toBe('translate(0px, 0px) scale(1)');
    await fire(view(), 'pointerdown', 100, 100);
    expect(view().classList.contains('panning')).toBe(true);
    await fire(window, 'pointermove', 160, 130);
    expect(img().style.transform).toBe('translate(60px, 30px) scale(1)');
    await fire(window, 'pointerup', 160, 130);
    expect(view().classList.contains('panning')).toBe(false);
    // further moves after release don't drag
    await fire(window, 'pointermove', 300, 300);
    expect(img().style.transform).toBe('translate(60px, 30px) scale(1)');
  });

  it('zooms in and out by steps around the centre, and resets position and zoom', async () => {
    await act(async () => button('Zoom in').click());
    expect(img().style.transform).toBe('translate(0px, 0px) scale(1.25)');
    expect(host.querySelector('.diagram-zoom-label')!.textContent).toBe('125%');
    await fire(view(), 'pointerdown', 0, 0);
    await fire(window, 'pointermove', 40, 0);
    await fire(window, 'pointerup', 40, 0);
    await act(async () => button('Zoom out').click());
    // zooming about the centre scales the offset too, so the diagram doesn't jump
    expect(img().style.transform).toBe('translate(32px, 0px) scale(1)');
    await act(async () => button('Reset view').click());
    expect(img().style.transform).toBe('translate(0px, 0px) scale(1)');
    expect(button('Reset view').disabled).toBe(true);
  });

  it('does not start a drag from the zoom buttons', async () => {
    await fire(button('Zoom in'), 'pointerdown', 0, 0);
    expect(view().classList.contains('panning')).toBe(false);
  });

  it('resizes the card from its bottom edge, within limits, and fits again on double-click', async () => {
    const onHeight = vi.fn();
    await act(async () => root.render(createElement(ZoomableDiagram, { src: 'data:image/svg+xml,<svg/>', height: 300, onHeight })));
    const handle = host.querySelector<HTMLElement>('.diagram-resize')!;
    expect(view().style.height).toBe('300px');
    await fire(handle, 'pointerdown', 0, 500);
    await fire(window, 'pointermove', 0, 620);
    expect(view().style.height).toBe('420px'); // follows the pointer while dragging
    expect(view().classList.contains('panning')).toBe(false); // resizing doesn't pan
    await fire(window, 'pointerup', 0, 620);
    expect(onHeight).toHaveBeenLastCalledWith(420);

    await fire(handle, 'pointerdown', 0, 500);
    await fire(window, 'pointermove', 0, -5000);
    await fire(window, 'pointerup', 0, -5000);
    expect(onHeight).toHaveBeenLastCalledWith(DIAGRAM_MIN_H);
    await fire(handle, 'pointerdown', 0, 0);
    await fire(window, 'pointermove', 0, 99999);
    await fire(window, 'pointerup', 0, 99999);
    expect(onHeight).toHaveBeenLastCalledWith(DIAGRAM_MAX_H);

    await act(async () => void handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(onHeight).toHaveBeenLastCalledWith(undefined);
  });

  it('has no resize handle in a read-only doc', async () => {
    await act(async () => root.render(createElement(ZoomableDiagram, { src: 'data:image/svg+xml,<svg/>', readOnly: true, onHeight: () => {} })));
    expect(host.querySelector('.diagram-resize')).toBeNull();
  });
});
