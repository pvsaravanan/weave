import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ShapeElement, TextElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { ShapeView, TextView, textCss } = await import('../src/edgeless/elements');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const shape = (extra: Partial<ShapeElement> = {}): ShapeElement => ({
  id: 's1',
  type: 'shape',
  shape: 'rect',
  x: 0,
  y: 0,
  w: 120,
  h: 80,
  fill: '#eee',
  stroke: '#333',
  strokeWidth: 2,
  text: 'Hi',
  textColor: '#000',
  fontSize: 18,
  ...extra,
});
const render = (el: ShapeElement) => act(async () => root.render(createElement(ShapeView, { docId: 'd', el, editing: false, onDoneEditing: () => {} })));

describe('shape and text styles', () => {
  it('dashes the border and adds a shadow', async () => {
    await render(shape({ strokeStyle: 'dash', shadow: true }));
    expect(host.querySelector('svg')!.getAttribute('stroke-dasharray')).toBe('10 8');
    expect(host.querySelector('.el-shape')!.classList.contains('shadow')).toBe(true);
  });

  it('draws a hand-drawn outline that stays the same for the same shape', async () => {
    await render(shape({ sketch: true }));
    const first = host.querySelector('svg path')!.getAttribute('d');
    expect(host.querySelector('svg')!.getAttribute('stroke')).toBe('none'); // the plain outline is hidden
    await render(shape({ sketch: true, fill: '#fff' }));
    expect(host.querySelector('svg path')!.getAttribute('d')).toBe(first);
  });

  it('applies font, weight, italic and alignment', async () => {
    await render(shape({ font: 'serif', weight: 600, italic: true, align: 'left' }));
    const t = host.querySelector<HTMLElement>('.shape-text')!;
    expect(t.style.fontWeight).toBe('600');
    expect(t.style.fontStyle).toBe('italic');
    expect(t.style.fontFamily).toContain('Lora Variable'); // a font that ships with the app
    expect(t.classList.contains('align-left')).toBe(true);
    // older bold text reads as weight 700
    expect(textCss({ bold: true }).fontWeight).toBe(700);
    const text: TextElement = { id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'x', color: '#000', fontSize: 20, font: 'mono', align: 'right' };
    await act(async () => root.render(createElement(TextView, { docId: 'd', el: text, editing: false, onDoneEditing: () => {} })));
    expect(host.querySelector<HTMLElement>('.el-text')!.style.textAlign).toBe('right');
  });

  it('typing goes into a one-line box inside the centring wrapper (so an empty shape’s caret starts centred)', async () => {
    await act(async () => root.render(createElement(ShapeView, { docId: 'd', el: shape({ text: '' }), editing: true, onDoneEditing: () => {} })));
    const wrap = host.querySelector<HTMLElement>('.shape-text')!;
    const edit = wrap.querySelector<HTMLElement>('.shape-text-edit')!;
    expect(wrap.getAttribute('contenteditable')).toBeNull();
    expect(edit.getAttribute('contenteditable')).toBe('true');
    expect(document.activeElement).toBe(edit);
    // the styles live on the wrapper and are inherited
    expect(wrap.style.fontSize).toBe('18px');
  });
});
