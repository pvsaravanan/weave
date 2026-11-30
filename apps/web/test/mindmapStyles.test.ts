import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { MindmapElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { MindmapView } = await import('../src/edgeless/mindmapView');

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

const map = (style: 1 | 2 | 3 | 4): MindmapElement => ({
  id: 'm',
  type: 'mindmap',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  style,
  layout: 'right',
  root: { id: 'r', text: 'Mind Map', children: ['a', 'b', 'c'].map((id) => ({ id, text: 'Text', children: [] })) },
});
const render = (style: 1 | 2 | 3 | 4) =>
  act(async () =>
    root.render(
      createElement(MindmapView, { docId: 'd', el: map(style), focus: null, editingNode: null, dropTarget: null, onDoneEditing: () => {}, onToggle: () => {} }),
    ),
  );
const lines = () => [...host.querySelectorAll('.mind-links path')];

describe('mind map styles', () => {
  it('style 1 and 2: curves in the branch colours (purple, pink, orange first)', async () => {
    for (const s of [1, 2] as const) {
      await render(s);
      expect(host.querySelector('.el-mindmap')!.classList.contains(`mind-style-${s}`)).toBe(true);
      expect(lines().map((l) => l.getAttribute('stroke'))).toEqual(['var(--c-purple)', 'var(--c-pink)', 'var(--c-orange)']);
      expect(lines().every((l) => l.getAttribute('d')!.includes('C'))).toBe(true);
    }
  });

  it('style 2: each line runs to the middle of its topic (no underline)', async () => {
    await render(2);
    // lines are drawn in layout coordinates, shifted into the map's box by the group's offset
    const [ox, oy] = host
      .querySelector('.mind-links g')!
      .getAttribute('transform')!
      .match(/translate\(([^ ]+) ([^)]+)\)/)!
      .slice(1)
      .map(Number);
    const nodes = [...host.querySelectorAll<HTMLElement>('.mind-node')].slice(1);
    lines().forEach((l, i) => {
      const [ex, ey] = l.getAttribute('d')!.trim().split(' ').at(-1)!.split(',').map(Number);
      const n = nodes[i];
      expect(ex + ox).toBeCloseTo(parseFloat(n.style.left), 1);
      expect(ey + oy).toBeCloseTo(parseFloat(n.style.top) + parseFloat(n.style.minHeight) / 2, 1);
    });
  });

  it('style 3: black right-angled lines; style 4: yellow curves', async () => {
    await render(3);
    expect(lines().every((l) => l.getAttribute('stroke') === 'var(--c-ink)' && /H.*V.*H/.test(l.getAttribute('d')!))).toBe(true);
    await render(4);
    expect(lines().every((l) => l.getAttribute('stroke') === 'var(--mind-yellow)' && l.getAttribute('d')!.includes('C'))).toBe(true);
  });
});
