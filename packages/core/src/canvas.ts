import type { Rect } from './geometry';

/**
 * Whiteboard geometry: snapping guides, align / distribute / tidy up, rotation, elbow routes and
 * hand-drawn outlines. Pure functions over plain rectangles (model coordinates).
 */

/* ---------- snapping ---------- */

/** A guide line to draw while snapping: vertical (`x`) or horizontal (`y`), spanning `from`–`to`. */
export interface Guide {
  axis: 'x' | 'y';
  pos: number;
  from: number;
  to: number;
}

const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w];
const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h];

/** The smallest shift (within `threshold`) that lines one of `mine` up with one of `theirs`. */
function bestShift(mine: number[], theirs: number[], threshold: number): number | null {
  let best: number | null = null;
  for (const a of mine)
    for (const b of theirs) {
      const d = b - a;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  return best;
}

/** Guides for every line `r` now shares with the others (after snapping). */
function guidesFor(r: Rect, others: Rect[], eps = 0.5): Guide[] {
  const out: Guide[] = [];
  for (const o of others) {
    for (const a of xs(r))
      if (xs(o).some((b) => Math.abs(a - b) <= eps)) out.push({ axis: 'x', pos: a, from: Math.min(r.y, o.y), to: Math.max(r.y + r.h, o.y + o.h) });
    for (const a of ys(r))
      if (ys(o).some((b) => Math.abs(a - b) <= eps)) out.push({ axis: 'y', pos: a, from: Math.min(r.x, o.x), to: Math.max(r.x + r.w, o.x + o.w) });
  }
  return mergeGuides(out);
}

function mergeGuides(gs: Guide[]): Guide[] {
  const byKey = new Map<string, Guide>();
  for (const g of gs) {
    const k = `${g.axis}:${Math.round(g.pos * 2) / 2}`;
    const cur = byKey.get(k);
    if (cur) {
      cur.from = Math.min(cur.from, g.from);
      cur.to = Math.max(cur.to, g.to);
    } else byKey.set(k, { ...g });
  }
  return [...byKey.values()];
}

/**
 * Moving `r` (already offset by the drag): how much more to move it so an edge or centre lines up
 * with another element's (within `threshold`), and the guides to show.
 */
export function snapMove(r: Rect, others: Rect[], threshold: number): { dx: number; dy: number; guides: Guide[]; gaps: GapGuide[] } {
  const ex = bestShift(xs(r), others.flatMap(xs), threshold);
  const ey = bestShift(ys(r), others.flatMap(ys), threshold);
  // even spacing competes with edge lines: the smaller correction wins on each axis
  const gx = spacingShift(r, others, 'x', threshold);
  const gy = spacingShift(r, others, 'y', threshold);
  const pick = (edge: number | null, gap: { shift: number } | null) =>
    gap && (edge === null || Math.abs(gap.shift) < Math.abs(edge)) ? { d: gap.shift, gap: true } : { d: edge ?? 0, gap: false };
  const px = pick(ex, gx);
  const py = pick(ey, gy);
  const snapped = { ...r, x: r.x + px.d, y: r.y + py.d };
  const lines = px.d || py.d || others.length ? guidesFor(snapped, others) : [];
  const gaps = [...(px.gap ? spacingGuides(snapped, others, 'x') : []), ...(py.gap ? spacingGuides(snapped, others, 'y') : [])];
  return { dx: px.d, dy: py.d, guides: lines, gaps };
}

/* ---------- even spacing ---------- */

/** A gap to mark while spacing evenly: from `from` to `to` along `axis`, drawn at `at` across it. */
export interface GapGuide {
  axis: 'x' | 'y';
  from: number;
  to: number;
  at: number;
}

const lo = (r: Rect, axis: 'x' | 'y') => (axis === 'x' ? r.x : r.y);
const hi = (r: Rect, axis: 'x' | 'y') => (axis === 'x' ? r.x + r.w : r.y + r.h);
const size = (r: Rect, axis: 'x' | 'y') => (axis === 'x' ? r.w : r.h);
/** Whether two boxes share some of the other axis (are in the same row / column). */
const overlapsAcross = (a: Rect, b: Rect, axis: 'x' | 'y') => (axis === 'x' ? a.y < b.y + b.h && b.y < a.y + a.h : a.x < b.x + b.w && b.x < a.x + a.w);

/**
 * Where `r` would sit with even gaps along `axis` among the boxes in its row (or column): halfway
 * between its two neighbours, or one gap past a neighbour that is the same gap from the next.
 */
function spacingCandidates(r: Rect, others: Rect[], axis: 'x' | 'y'): number[] {
  const row = others.filter((o) => overlapsAcross(o, r, axis));
  const before = row.filter((o) => hi(o, axis) <= lo(r, axis) + 1).sort((a, b) => hi(b, axis) - hi(a, axis));
  const after = row.filter((o) => lo(o, axis) >= hi(r, axis) - 1).sort((a, b) => lo(a, axis) - lo(b, axis));
  const out: number[] = [];
  const [p, n] = [before[0], after[0]];
  if (p && n) out.push((hi(p, axis) + lo(n, axis) - size(r, axis)) / 2);
  // continuing a row: the gap between the two boxes before, repeated
  if (before.length > 1) {
    const g = lo(before[0], axis) - hi(before[1], axis);
    if (g > 0) out.push(hi(before[0], axis) + g);
  }
  if (after.length > 1) {
    const g = lo(after[1], axis) - hi(after[0], axis);
    if (g > 0) out.push(lo(after[0], axis) - g - size(r, axis));
  }
  return out;
}

function spacingShift(r: Rect, others: Rect[], axis: 'x' | 'y', threshold: number): { shift: number } | null {
  let best: number | null = null;
  for (const c of spacingCandidates(r, others, axis)) {
    const d = c - lo(r, axis);
    if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
  }
  return best === null ? null : { shift: best };
}

/** The equal gaps around `r` (already in place) to mark. */
function spacingGuides(r: Rect, others: Rect[], axis: 'x' | 'y'): GapGuide[] {
  const row = others.filter((o) => overlapsAcross(o, r, axis));
  const all = [...row, r].sort((a, b) => lo(a, axis) - lo(b, axis));
  const i = all.indexOf(r);
  const gapAt = (k: number) => (k > 0 && k < all.length ? lo(all[k], axis) - hi(all[k - 1], axis) : NaN);
  const mine = [gapAt(i), gapAt(i + 1)].filter((g) => g > 0);
  const out: GapGuide[] = [];
  for (let k = 1; k < all.length; k++) {
    const g = gapAt(k);
    if (!(g > 0) || !mine.some((m) => Math.abs(m - g) < 0.75)) continue;
    const a = all[k - 1];
    const b = all[k];
    const across = axis === 'x' ? (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2 : (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2;
    out.push({ axis, from: hi(a, axis), to: lo(b, axis), at: across });
  }
  return out.length > 1 ? out : [];
}

/**
 * Resizing `r` from `handle` (n, ne, e…): snap only the edges being dragged. Returns the adjusted
 * rectangle and its guides.
 */
export function snapResize(r: Rect, handle: string, others: Rect[], threshold: number): { rect: Rect; guides: Guide[] } {
  let { x, y, w, h } = r;
  const ox = others.flatMap(xs);
  const oy = others.flatMap(ys);
  if (handle.includes('e')) w += bestShift([x + w], ox, threshold) ?? 0;
  if (handle.includes('w')) {
    const d = bestShift([x], ox, threshold) ?? 0;
    x += d;
    w -= d;
  }
  if (handle.includes('s')) h += bestShift([y + h], oy, threshold) ?? 0;
  if (handle.includes('n')) {
    const d = bestShift([y], oy, threshold) ?? 0;
    y += d;
    h -= d;
  }
  const rect = { x, y, w, h };
  return { rect, guides: guidesFor(rect, others).filter((g) => (g.axis === 'x' ? /[ew]/.test(handle) : /[ns]/.test(handle))) };
}

/* ---------- align, distribute, tidy up ---------- */

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** New top-left positions (by index) that line the rectangles up along their combined bounds. */
export function alignRects(rects: Rect[], how: Alignment): [number, number][] {
  if (!rects.length) return [];
  const minX = Math.min(...rects.map((r) => r.x));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  return rects.map((r) => {
    switch (how) {
      case 'left':
        return [minX, r.y];
      case 'center':
        return [(minX + maxX) / 2 - r.w / 2, r.y];
      case 'right':
        return [maxX - r.w, r.y];
      case 'top':
        return [r.x, minY];
      case 'middle':
        return [r.x, (minY + maxY) / 2 - r.h / 2];
      case 'bottom':
        return [r.x, maxY - r.h];
    }
  });
}

/** Even gaps between the rectangles along an axis; the first and last stay where they are. */
export function distributeRects(rects: Rect[], axis: 'x' | 'y'): [number, number][] {
  const out: [number, number][] = rects.map((r) => [r.x, r.y]);
  if (rects.length < 3) return out;
  const pos = (r: Rect) => (axis === 'x' ? r.x : r.y);
  const size = (r: Rect) => (axis === 'x' ? r.w : r.h);
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => pos(a.r) - pos(b.r));
  const first = order[0].r;
  const last = order[order.length - 1].r;
  const span = pos(last) + size(last) - pos(first);
  const total = order.reduce((s, o) => s + size(o.r), 0);
  const gap = (span - total) / (order.length - 1);
  let at = pos(first);
  for (const { r, i } of order) {
    out[i] = axis === 'x' ? [at, r.y] : [r.x, at];
    at += size(r) + gap;
  }
  return out;
}

/**
 * Tidy up: lay the rectangles out in rows (reading order kept), starting where they start, with
 * an even gap. About as many columns as rows.
 */
export function arrangeGrid(rects: Rect[], gap = 40): [number, number][] {
  if (!rects.length) return [];
  const cols = Math.ceil(Math.sqrt(rects.length));
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => a.r.y + a.r.h / 2 - (b.r.y + b.r.h / 2) || a.r.x - b.r.x);
  // rows in reading order, then left to right within each row
  const rows: (typeof order)[] = [];
  for (let k = 0; k < order.length; k += cols) rows.push(order.slice(k, k + cols).sort((a, b) => a.r.x - b.r.x));
  const startX = Math.min(...rects.map((r) => r.x));
  let y = Math.min(...rects.map((r) => r.y));
  const out: [number, number][] = new Array(rects.length);
  const colW = Array.from({ length: cols }, (_, c) => Math.max(0, ...rows.map((row) => row[c]?.r.w ?? 0)));
  for (const row of rows) {
    let x = startX;
    row.forEach(({ i }, c) => {
      out[i] = [x, y];
      x += colW[c] + gap;
    });
    y += Math.max(...row.map((o) => o.r.h)) + gap;
  }
  return out;
}

/* ---------- rotation ---------- */

export function rotatePoint(px: number, py: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c];
}

/** The axis-aligned box around `r` turned by `deg` about its centre. */
export function rotatedBounds(r: Rect, deg = 0): Rect {
  if (!deg) return r;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const pts = [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ].map(([x, y]) => rotatePoint(x, y, cx, cy, deg));
  const px = pts.map((p) => p[0]);
  const py = pts.map((p) => p[1]);
  const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
  return { x: r3(Math.min(...px)), y: r3(Math.min(...py)), w: r3(Math.max(...px) - Math.min(...px)), h: r3(Math.max(...py) - Math.min(...py)) };
}

/** The angle (degrees, 0 = up) from a centre to the pointer, snapped to 15° steps with `step`. */
export function angleTo(cx: number, cy: number, px: number, py: number, step = false): number {
  let deg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90;
  if (step) deg = Math.round(deg / 15) * 15;
  deg = ((deg % 360) + 360) % 360;
  return Math.round(deg * 10) / 10;
}

/* ---------- connectors ---------- */

export type Side = 'top' | 'right' | 'bottom' | 'left';

export function sidePoint(r: Rect, side: Side, pad = 0): [number, number] {
  switch (side) {
    case 'top':
      return [r.x + r.w / 2, r.y - pad];
    case 'bottom':
      return [r.x + r.w / 2, r.y + r.h + pad];
    case 'left':
      return [r.x - pad, r.y + r.h / 2];
    case 'right':
      return [r.x + r.w + pad, r.y + r.h / 2];
  }
}

/**
 * A right-angled route from a to b. When a end sits on a box, it leaves from the side facing the
 * other end; the route turns once or twice, at the halfway line.
 */
export function elbowRoute(a: { rect?: Rect; x: number; y: number }, b: { rect?: Rect; x: number; y: number }, pad = 4): [number, number][] {
  const ca: [number, number] = a.rect ? [a.rect.x + a.rect.w / 2, a.rect.y + a.rect.h / 2] : [a.x, a.y];
  const cb: [number, number] = b.rect ? [b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2] : [b.x, b.y];
  const dx = cb[0] - ca[0];
  const dy = cb[1] - ca[1];
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const sa: Side = horizontal ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
  const sb: Side = horizontal ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom';
  const p = a.rect ? sidePoint(a.rect, sa, pad) : ca;
  const q = b.rect ? sidePoint(b.rect, sb, pad + 2) : cb;
  if (horizontal) {
    if (Math.abs(p[1] - q[1]) < 0.5) return [p, q];
    const mx = (p[0] + q[0]) / 2;
    return [p, [mx, p[1]], [mx, q[1]], q];
  }
  if (Math.abs(p[0] - q[0]) < 0.5) return [p, q];
  const my = (p[1] + q[1]) / 2;
  return [p, [p[0], my], [q[0], my], q];
}

/** The point halfway along a polyline (for a connector's label). */
export function polylineMidpoint(pts: [number, number][]): [number, number] {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let half = seg.reduce((s, l) => s + l, 0) / 2;
  for (let i = 0; i < seg.length; i++) {
    if (half <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, half / seg[i]) : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
    }
    half -= seg[i];
  }
  return pts[0];
}

/* ---------- hand-drawn outlines ---------- */

/** A small deterministic random source (the same element always gets the same wobble). */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * A sketchy outline through `points` (closed): each side drawn twice with a little wobble, the
 * way a pen goes over a line. Returns an SVG path.
 */
export function roughOutline(points: [number, number][], seed: string, amount = 1.6): string {
  const rnd = seeded(seed);
  const j = (v: number) => v + (rnd() - 0.5) * 2 * amount;
  const parts: string[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points[(i + 1) % points.length];
      const len = Math.hypot(bx - ax, by - ay);
      const bow = Math.min(4, len / 40) * (rnd() - 0.5) * 2;
      const mx = (ax + bx) / 2 + (-(by - ay) / (len || 1)) * bow;
      const my = (ay + by) / 2 + ((bx - ax) / (len || 1)) * bow;
      parts.push(`M${j(ax).toFixed(1)},${j(ay).toFixed(1)} Q${j(mx).toFixed(1)},${j(my).toFixed(1)} ${j(bx).toFixed(1)},${j(by).toFixed(1)}`);
    }
  }
  return parts.join(' ');
}

/** Corner points of a shape kind inside a w×h box (ellipses as a 28-point polygon). */
export function shapePoints(kind: string, w: number, h: number, inset = 0): [number, number][] {
  const i = inset;
  switch (kind) {
    case 'ellipse':
      return Array.from({ length: 28 }, (_, k) => {
        const a = (k / 28) * Math.PI * 2;
        return [w / 2 + (w / 2 - i) * Math.cos(a), h / 2 + (h / 2 - i) * Math.sin(a)] as [number, number];
      });
    case 'diamond':
      return [
        [w / 2, i],
        [w - i, h / 2],
        [w / 2, h - i],
        [i, h / 2],
      ];
    case 'triangle':
      return [
        [w / 2, i],
        [w - i, h - i],
        [i, h - i],
      ];
    default:
      return [
        [i, i],
        [w - i, i],
        [w - i, h - i],
        [i, h - i],
      ];
  }
}
