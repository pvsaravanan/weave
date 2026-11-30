import { describe, expect, it, vi } from 'vitest';
import type { ConnectorElement, SurfaceElement } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { connectorCaps, connectorGeometry, connectorMode, dashArray } = await import('../src/edgeless/elements');

const box = (id: string, x: number, y: number) =>
  ({ id, type: 'shape', shape: 'rect', x, y, w: 100, h: 100, fill: '', stroke: '', strokeWidth: 1, text: '', textColor: '', fontSize: 14 }) as SurfaceElement;
const conn = (extra: Partial<ConnectorElement> = {}): ConnectorElement => ({
  id: 'c',
  type: 'connector',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  source: { id: 'a', x: 0, y: 0 },
  target: { id: 'b', x: 0, y: 0 },
  stroke: '',
  strokeWidth: 2,
  curved: false,
  arrow: true,
  ...extra,
});
const byId = new Map([box('a', 0, 0), box('b', 400, 300)].map((e) => [e.id, e]));

describe('connectors', () => {
  it('reads older connectors: curved → curve, arrow → an arrow at the end', () => {
    expect(connectorMode(conn({ curved: true }))).toBe('curve');
    expect(connectorMode(conn())).toBe('straight');
    expect(connectorCaps(conn())).toEqual(['none', 'arrow']);
    expect(connectorCaps(conn({ arrow: false }))).toEqual(['none', 'none']);
    expect(connectorCaps(conn({ startStyle: 'circle', endStyle: 'diamond' }))).toEqual(['circle', 'diamond']);
  });

  it('elbowed lines leave and arrive at the facing sides, at right angles', () => {
    const g = connectorGeometry(conn({ mode: 'elbow' }), byId);
    expect(g.start).toEqual([104, 50]);
    expect(g.end[0]).toBeLessThan(400);
    for (let i = 1; i < g.pts.length; i++) expect(g.pts[i][0] === g.pts[i - 1][0] || g.pts[i][1] === g.pts[i - 1][1]).toBe(true);
    expect(g.d).toContain('Q'); // rounded corners
  });

  it('puts the label halfway along the line', () => {
    const g = connectorGeometry(conn({ source: { x: 0, y: 0 }, target: { x: 100, y: 0 } }), new Map());
    expect(g.mid).toEqual([50, 0]);
    expect(g.endAngle).toBe(0);
  });

  it('dashes and dots scale with the width', () => {
    expect(dashArray('dash', 2)).toBe('10 8');
    expect(dashArray('dot', 2)).toBe('0 6');
    expect(dashArray(undefined, 2)).toBeUndefined();
  });
});
