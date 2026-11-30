import type { MindNode } from '@weave/model/types';
import { uid } from './id';

/**
 * Mind map layout and tree edits. Layout is computed (never stored): each node gets a box, the
 * root at (0, 0) of the map; branches grow right, left, or both ways ("balance").
 */

export interface LaidNode {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  parentId: string | null;
  /** which way the branch grows from the root */
  side: 1 | -1;
  /** index of the root's child this node descends from (for branch colours); -1 for the root */
  branch: number;
  childCount: number;
  collapsed: boolean;
}

export interface MindmapLayout {
  nodes: LaidNode[];
  /** bounds of the whole map relative to the root's top-left */
  bounds: { x: number; y: number; w: number; h: number };
}

const H_GAP = 56;
const V_GAP = 14;
const MAX_W = 240;

export const fontSizeAt = (depth: number) => (depth === 0 ? 20 : depth === 1 ? 16 : 14);

/** A node's box from its text (an estimate, so layout doesn't depend on the page). */
export function nodeSize(text: string, depth: number): { w: number; h: number } {
  const fs = fontSizeAt(depth);
  const padX = depth === 0 ? 22 : 14;
  const padY = depth === 0 ? 12 : 8;
  const charW = fs * 0.56;
  const lineH = fs * 1.35;
  const longest = Math.max(1, ...(text || ' ').split('\n').map((l) => l.length));
  const raw = longest * charW;
  const inner = Math.min(MAX_W - padX * 2, Math.max(fs * 2, raw));
  const lines = (text || ' ').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * charW) / inner)), 0);
  return { w: Math.round(inner + padX * 2), h: Math.round(lines * lineH + padY * 2) };
}

interface Sized {
  node: MindNode;
  w: number;
  h: number;
  depth: number;
  kids: Sized[];
  /** height of the subtree */
  span: number;
}

/** Measures a topic's box from its text (the page measures real text; the estimate is the fallback). */
export type MeasureNode = (text: string, depth: number) => { w: number; h: number };

/** A topic's box: its text's size, or bigger when resized by hand. */
const boxOf = (node: MindNode, depth: number, measure: MeasureNode) => {
  const m = measure(node.text, depth);
  return { w: Math.max(m.w, node.w ?? 0), h: Math.max(m.h, node.h ?? 0) };
};

function size(node: MindNode, depth: number, kidsOf: (n: MindNode, d: number) => MindNode[], measure: MeasureNode): Sized {
  const { w, h } = boxOf(node, depth, measure);
  const kids = kidsOf(node, depth).map((k) => size(k, depth + 1, () => (k.collapsed ? [] : k.children), measure));
  const kidsSpan = kids.reduce((s, k) => s + k.span, 0) + V_GAP * Math.max(0, kids.length - 1);
  return { node, w, h, depth, kids, span: Math.max(h, kidsSpan) };
}

/** Lay out the subtree `s` with its node's vertical centre at `cy`, its near edge at `x`. */
function place(s: Sized, x: number, cy: number, side: 1 | -1, parentId: string | null, branch: number, out: LaidNode[]) {
  const left = side === 1 ? x : x - s.w;
  out.push({
    id: s.node.id,
    text: s.node.text,
    x: left,
    y: cy - s.h / 2,
    w: s.w,
    h: s.h,
    depth: s.depth,
    parentId,
    side,
    branch,
    childCount: s.node.children.length,
    collapsed: !!s.node.collapsed && s.node.children.length > 0,
  });
  const kidsSpan = s.kids.reduce((t, k) => t + k.span, 0) + V_GAP * Math.max(0, s.kids.length - 1);
  let y = cy - kidsSpan / 2;
  const nx = side === 1 ? left + s.w + H_GAP : left - H_GAP;
  for (const k of s.kids) {
    place(k, nx, y + k.span / 2, side, s.node.id, branch, out);
    y += k.span + V_GAP;
  }
}

export function layoutMindmap(root: MindNode, layout: 'right' | 'left' | 'balance', measure: MeasureNode = nodeSize): MindmapLayout {
  const rootSize = boxOf(root, 0, measure);
  const kids = root.collapsed ? [] : root.children;
  // balance: alternate the root's children right and left
  const right = layout === 'left' ? [] : layout === 'right' ? kids : kids.filter((_, i) => i % 2 === 0);
  const left = layout === 'left' ? kids : layout === 'right' ? [] : kids.filter((_, i) => i % 2 === 1);
  const out: LaidNode[] = [
    {
      id: root.id,
      text: root.text,
      x: 0,
      y: 0,
      w: rootSize.w,
      h: rootSize.h,
      depth: 0,
      parentId: null,
      side: 1,
      branch: -1,
      childCount: root.children.length,
      collapsed: !!root.collapsed && root.children.length > 0,
    },
  ];
  const cy = rootSize.h / 2;
  for (const [list, side] of [
    [right, 1],
    [left, -1],
  ] as const) {
    const sized = list.map((k) => size(k, 1, () => (k.collapsed ? [] : k.children), measure));
    const span = sized.reduce((s, k) => s + k.span, 0) + V_GAP * Math.max(0, sized.length - 1);
    let y = cy - span / 2;
    for (const k of sized) {
      const branch = kids.indexOf(k.node);
      place(k, side === 1 ? rootSize.w + H_GAP : -H_GAP, y + k.span / 2, side, root.id, branch, out);
      y += k.span + V_GAP;
    }
  }
  // topics moved by hand: each carries its branch (offsets add up down the tree)
  const nodeById = new Map<string, MindNode>();
  const walk = (n: MindNode) => (nodeById.set(n.id, n), n.children.forEach(walk));
  walk(root);
  const laidById = new Map(out.map((n) => [n.id, n]));
  const offset = (id: string | null): [number, number] => {
    if (!id) return [0, 0];
    const n = nodeById.get(id);
    const [px, py] = offset(laidById.get(id)?.parentId ?? null);
    return [px + (n?.dx ?? 0), py + (n?.dy ?? 0)];
  };
  for (const n of out) {
    if (n.depth === 0) continue;
    const [ox, oy] = offset(n.id);
    n.x += ox;
    n.y += oy;
  }
  const minX = Math.min(...out.map((n) => n.x));
  const minY = Math.min(...out.map((n) => n.y));
  const maxX = Math.max(...out.map((n) => n.x + n.w));
  const maxY = Math.max(...out.map((n) => n.y + n.h));
  return { nodes: out, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

/* ---------- tree edits (return new trees, never change the one given) ---------- */

export function findNode(root: MindNode, id: string): MindNode | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const hit = findNode(c, id);
    if (hit) return hit;
  }
  return null;
}

export function parentOf(root: MindNode, id: string): MindNode | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const hit = parentOf(c, id);
    if (hit) return hit;
  }
  return null;
}

/** A copy of the tree with node `id` replaced by `fn(node)`. */
export function mapNode(root: MindNode, id: string, fn: (n: MindNode) => MindNode): MindNode {
  if (root.id === id) return fn(root);
  let changed = false;
  const children = root.children.map((c) => {
    const n = mapNode(c, id, fn);
    if (n !== c) changed = true;
    return n;
  });
  return changed ? { ...root, children } : root;
}

export const newMindNode = (text = ''): MindNode => ({ id: uid(), text, children: [] });

/** Add a child at the end (opening the node if it was collapsed). */
export function addChild(root: MindNode, parentId: string, child: MindNode): MindNode {
  return mapNode(root, parentId, (n) => ({ ...n, collapsed: undefined, children: [...n.children, child] }));
}

/** Add a sibling right after `id` (a sibling of the root is a child of it). */
export function addSibling(root: MindNode, id: string, sib: MindNode): MindNode {
  const p = parentOf(root, id);
  if (!p) return addChild(root, root.id, sib);
  return mapNode(root, p.id, (n) => {
    const i = n.children.findIndex((c) => c.id === id);
    const children = [...n.children];
    children.splice(i + 1, 0, sib);
    return { ...n, children };
  });
}

/** Remove a node and what's under it (the root can't be removed this way). */
export function removeNode(root: MindNode, id: string): MindNode {
  const p = parentOf(root, id);
  if (!p) return root;
  return mapNode(root, p.id, (n) => ({ ...n, children: n.children.filter((c) => c.id !== id) }));
}

/** Move a node (with its subtree) under another, unless that would put it inside itself. */
export function reparent(root: MindNode, id: string, newParentId: string): MindNode | null {
  if (id === root.id || id === newParentId) return null;
  const node = findNode(root, id);
  if (!node || findNode(node, newParentId)) return null;
  if (parentOf(root, id)?.id === newParentId) return null;
  return addChild(removeNode(root, id), newParentId, node);
}

/** The starter map the mind map tool places. */
export function starterMindmap(): MindNode {
  return { id: uid(), text: 'Central topic', children: [newMindNode('Idea 1'), newMindNode('Idea 2'), newMindNode('Idea 3')] };
}

/** Undo hand moves and resizes everywhere: back to the automatic layout. */
export function tidyMindmap(n: MindNode): MindNode {
  const { dx: _x, dy: _y, w: _w, h: _h, ...rest } = n;
  return { ...rest, children: n.children.map(tidyMindmap) };
}

/** Whether anything in the map was moved or resized by hand. */
export const hasHandLayout = (n: MindNode): boolean =>
  n.dx !== undefined || n.dy !== undefined || n.w !== undefined || n.h !== undefined || n.children.some(hasHandLayout);

/** All node ids in reading order (for keyboard moves). */
export function flatten(root: MindNode): MindNode[] {
  return [root, ...root.children.flatMap(flatten)];
}

/* ---------- import ---------- */

/**
 * A mind map from a FreeMind (.mm) or OPML file. FreeMind nodes carry their text in TEXT (or a
 * rich-content body); OPML outlines in `text` (or `title`). Returns null when the file is neither.
 */
export function parseMindmapFile(source: string): MindNode | null {
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(source, 'application/xml');
  } catch {
    return null;
  }
  if (doc.getElementsByTagName('parsererror').length) return null;
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const kids = (el: Element, tag: string) => [...el.children].filter((c) => c.tagName.toLowerCase() === tag);
  const MAX_NODES = 2000;
  let count = 0;

  const fromFreemind = (el: Element): MindNode | null => {
    if (++count > MAX_NODES) return null;
    const rich = kids(el, 'richcontent').find((r) => (r.getAttribute('TYPE') ?? 'NODE').toUpperCase() === 'NODE');
    const text = clean(el.getAttribute('TEXT')) || clean(rich?.textContent);
    return {
      id: uid(),
      text,
      children: kids(el, 'node')
        .map(fromFreemind)
        .filter((n): n is MindNode => !!n),
      ...(el.getAttribute('FOLDED') === 'true' ? { collapsed: true } : {}),
    };
  };
  const fromOutline = (el: Element): MindNode | null => {
    if (++count > MAX_NODES) return null;
    const text = clean(el.getAttribute('text')) || clean(el.getAttribute('title'));
    return {
      id: uid(),
      text,
      children: kids(el, 'outline')
        .map(fromOutline)
        .filter((n): n is MindNode => !!n),
    };
  };

  const root = doc.documentElement;
  const name = root.tagName.toLowerCase();
  if (name === 'map') {
    const top = kids(root, 'node')[0];
    return top ? fromFreemind(top) : null;
  }
  if (name === 'opml') {
    const body = kids(root, 'body')[0];
    const outlines = body ? kids(body, 'outline') : [];
    if (!outlines.length) return null;
    // one top outline is the centre; several hang off the document's title
    if (outlines.length === 1) return fromOutline(outlines[0]);
    const title = clean(kids(root, 'head')[0]?.getElementsByTagName('title')[0]?.textContent) || 'Outline';
    return { id: uid(), text: title, children: outlines.map(fromOutline).filter((n): n is MindNode => !!n) };
  }
  return null;
}
