import { describe, expect, it, vi } from 'vitest';
import type { Doc, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { applyOffsets, boundsFor, movingSet } = await import('../src/edgeless/arrange');

const shape = (id: string, x: number, y: number, extra: Partial<SurfaceElement> = {}) =>
  ({
    id,
    type: 'shape',
    shape: 'rect',
    x,
    y,
    w: 100,
    h: 50,
    fill: '',
    stroke: '',
    strokeWidth: 1,
    text: '',
    textColor: '',
    fontSize: 14,
    ...extra,
  }) as SurfaceElement;
const frame = (id: string, x: number, y: number, w: number, h: number) => ({ id, type: 'frame', x, y, w, h, title: 'F', background: '' }) as SurfaceElement;
const conn = (id: string, s: string | null, t: string | null) =>
  ({
    id,
    type: 'connector',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    source: s ? { id: s, x: 0, y: 0 } : { x: 5, y: 5 },
    target: t ? { id: t, x: 0, y: 0 } : { x: 9, y: 9 },
    stroke: '',
    strokeWidth: 1,
    curved: false,
    arrow: true,
  }) as SurfaceElement;
const doc = (els: SurfaceElement[]) => ({ elements: els }) as unknown as Doc;

describe('moving things on the canvas', () => {
  it('a frame carries what is inside it; connectors between moved things come along', () => {
    const els = [frame('f', 0, 0, 500, 500), shape('a', 10, 10), shape('b', 200, 200), shape('out', 900, 900), conn('ab', 'a', 'b'), conn('ao', 'a', 'out')];
    const byId = new Map(els.map((e) => [e.id, e]));
    expect([...movingSet(['f'], els, byId)].sort()).toEqual(['a', 'ab', 'b', 'f']);
  });

  it('groups move their members and measure by them', () => {
    const els = [
      { id: 'g', type: 'group', x: 0, y: 0, w: 0, h: 0, title: 'G' } as SurfaceElement,
      shape('a', 10, 10, { groupId: 'g' }),
      shape('b', 300, 100, { groupId: 'g' }),
    ];
    const byId = new Map(els.map((e) => [e.id, e]));
    expect(boundsFor(els[0], byId)).toEqual({ x: 10, y: 10, w: 390, h: 140 });
    const d = doc(els.map((e) => ({ ...e })));
    applyOffsets(d, new Map([['g', [5, -5]]]));
    expect(d.elements.map((e) => [e.id, e.x, e.y])).toEqual([
      ['g', 5, -5],
      ['a', 15, 5],
      ['b', 305, 95],
    ]);
  });

  it('a turned shape is measured by its corners', () => {
    const s = shape('r', 0, 0, { w: 100, h: 100, rotate: 90 });
    expect(boundsFor(s, new Map([['r', s]]))).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(boundsFor({ ...s, rotate: 45 } as SurfaceElement, new Map()).w).toBeCloseTo(141.4, 0);
  });

  it('moves a loose connector end with the connector', () => {
    const d = doc([conn('c', null, null)]);
    applyOffsets(d, new Map([['c', [10, 20]]]));
    const c = d.elements[0] as Extract<SurfaceElement, { type: 'connector' }>;
    expect([c.source.x, c.source.y, c.target.x, c.target.y]).toEqual([15, 25, 19, 29]);
  });
});
