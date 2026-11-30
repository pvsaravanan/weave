import type { Doc, SurfaceElement } from '@weave/model/types';
import { boundsOf, contains, type Rect } from '@weave/core/geometry';
import { rotatedBounds } from '@weave/core/canvas';
import { connectorBounds } from './elements';
import { mindmapBounds } from './mindmapView';

/**
 * Moving whole things on the canvas: a frame carries what sits inside it, a group its members,
 * and a connector's loose ends move with it (ends attached to an element follow that element).
 */

const groupBoxes = new WeakMap<Map<string, SurfaceElement>, Map<string, Rect>>();

/** Bounds of every group, from its members (cached per element map). */
function groupBounds(byId: Map<string, SurfaceElement>): Map<string, Rect> {
  let m = groupBoxes.get(byId);
  if (m) return m;
  const members = new Map<string, Rect[]>();
  for (const e of byId.values()) {
    if (!e.groupId || e.type === 'group') continue;
    const b = e.type === 'connector' ? connectorBounds(e, byId) : rotatedBounds(e, e.rotate);
    members.set(e.groupId, [...(members.get(e.groupId) ?? []), b]);
  }
  m = new Map([...members].map(([id, rs]) => [id, boundsOf(rs)!]));
  groupBoxes.set(byId, m);
  return m;
}

/** The box an element occupies on screen: connectors by their ends, groups by their members, turned shapes by their corners. */
export function boundsFor(e: SurfaceElement, byId: Map<string, SurfaceElement>): Rect {
  if (e.type === 'connector') return connectorBounds(e, byId);
  if (e.type === 'group') return groupBounds(byId).get(e.id) ?? { x: e.x, y: e.y, w: 0, h: 0 };
  if (e.type === 'mindmap') return mindmapBounds(e);
  return rotatedBounds(e, e.rotate);
}

/** Members of a group (direct). */
export const membersOf = (groupId: string, elements: SurfaceElement[]) => elements.filter((e) => e.groupId === groupId);

/**
 * Everything that moves when `ids` move: groups bring their members, frames what's inside them
 * (by position now), and connectors attached on both ends to moved things come along.
 */
export function movingSet(ids: string[], elements: SurfaceElement[], byId: Map<string, SurfaceElement>): Set<string> {
  const out = new Set<string>();
  const add = (id: string) => {
    if (out.has(id)) return;
    const e = byId.get(id);
    if (!e) return;
    out.add(id);
    if (e.type === 'group') for (const m of membersOf(id, elements)) add(m.id);
    if (e.type === 'frame') {
      for (const o of elements) if (o.id !== id && o.type !== 'group' && contains(e, boundsFor(o, byId))) add(o.id);
    }
  };
  ids.forEach(add);
  for (const e of elements)
    if (e.type === 'connector' && !out.has(e.id) && e.source.id && e.target.id && out.has(e.source.id) && out.has(e.target.id)) out.add(e.id);
  return out;
}

/** Shift elements (in a doc draft) by their own offsets; each id moves what belongs to it too. */
export function applyOffsets(d: Doc, offsets: Map<string, [number, number]>) {
  const els = d.elements as SurfaceElement[];
  const byId = new Map(els.map((e) => [e.id, e]));
  // what each moved id carries, computed before anything moves
  const carried = new Map<string, [number, number]>();
  for (const [id, off] of offsets) for (const m of movingSet([id], els, byId)) if (!carried.has(m)) carried.set(m, off);
  for (const e of els) {
    const off = carried.get(e.id);
    if (!off) continue;
    const [dx, dy] = off;
    if (!dx && !dy) continue;
    e.x += dx;
    e.y += dy;
    if (e.type === 'connector') {
      if (!e.source.id) e.source = { x: e.source.x + dx, y: e.source.y + dy };
      if (!e.target.id) e.target = { x: e.target.x + dx, y: e.target.y + dy };
    }
  }
}
