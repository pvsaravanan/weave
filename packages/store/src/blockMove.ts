import type { Block } from '@weave/model/types';
import { LIST_TYPES } from './ops';

/**
 * Moving blocks within and between notes. Blocks are a flat list where `indent` gives the
 * nesting: a block "owns" the blocks after it that are indented further (its children), and they
 * always move with it. These functions are pure: they return new arrays (or null when the move
 * would change nothing) and never touch the blocks they are given.
 */

export const MAX_INDENT = 6;

/** Where dragged blocks land relative to the target: above it, below it, or as its first child. */
export type DropPlace = 'before' | 'after' | 'in';

const ind = (b: Block | undefined) => b?.indent ?? 0;

function withIndent(b: Block, indent: number): Block {
  const n = Math.max(0, Math.min(MAX_INDENT, indent));
  if (n === ind(b)) return b;
  const { indent: _, ...rest } = b;
  return n ? { ...rest, indent: n } : rest;
}

/** Index just past block `i` and the blocks nested under it. */
export function unitEnd(blocks: Block[], i: number): number {
  const base = ind(blocks[i]);
  let j = i + 1;
  while (j < blocks.length && ind(blocks[j]) > base) j++;
  return j;
}

/**
 * What moves when `ids` are picked up: each of them with the blocks nested under it, in
 * document order. A picked block inside another picked block's subtree just comes along.
 * `heads` are the indexes of the top-level blocks of the group.
 */
export function moveSet(blocks: Block[], ids: string[]): { heads: number[]; indices: number[] } {
  const wanted = new Set(ids);
  const heads: number[] = [];
  const indices: number[] = [];
  let end = -1;
  blocks.forEach((b, i) => {
    if (i < end || !wanted.has(b.id)) return;
    heads.push(i);
    end = unitEnd(blocks, i);
    for (let k = i; k < end; k++) indices.push(k);
  });
  return { heads, indices };
}

/** The blocks of `ids` (with their children) and the list without them. */
export function takeBlocks(blocks: Block[], ids: string[]): { moving: Block[]; rest: Block[] } {
  const { indices } = moveSet(blocks, ids);
  const set = new Set(indices);
  return { moving: indices.map((i) => blocks[i]), rest: blocks.filter((_, i) => !set.has(i)) };
}

/** Whether every block picked up (not counting their children) can become a list item's child. */
export function canNest(moving: Block[]): boolean {
  if (!moving.length) return false;
  const top = Math.min(...moving.map(ind));
  return moving.filter((b) => ind(b) === top).every((b) => LIST_TYPES.has(b.type));
}

/**
 * Insert `moving` into `list` at `place` relative to `targetId`, re-levelled so the top blocks sit
 * at the drop point's level and the rest keep their nesting under them.
 *
 * "after" lands right below the target row: if the target has children it goes in front of them,
 * at their level (where the drop line is drawn), not after the whole subtree.
 * "below" (used for keyboard moves) lands after the target's whole subtree, at the target's level.
 */
export function insertBlocks(list: Block[], moving: Block[], targetId: string, place: DropPlace | 'below'): Block[] | null {
  const t = list.findIndex((b) => b.id === targetId);
  if (t < 0 || !moving.length) return null;
  const target = list[t];
  let at: number;
  let level: number;
  if (place === 'before') [at, level] = [t, ind(target)];
  else if (place === 'in') [at, level] = [t + 1, ind(target) + 1];
  else if (place === 'below') [at, level] = [unitEnd(list, t), ind(target)];
  else {
    at = t + 1;
    const next = list[t + 1];
    level = next && ind(next) > ind(target) ? ind(next) : ind(target);
  }
  const top = Math.min(...moving.map(ind));
  const shifted = moving.map((b) => withIndent(b, ind(b) - top + level));
  return [...list.slice(0, at), ...shifted, ...list.slice(at)];
}

const sameLayout = (a: Block[], b: Block[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id && ind(x) === ind(b[i]));

/** Drag and drop within one note. Null when the target is being moved or nothing would change. */
export function dropWithin(blocks: Block[], ids: string[], targetId: string, place: DropPlace | 'below'): Block[] | null {
  const { moving, rest } = takeBlocks(blocks, ids);
  if (!moving.length || !rest.some((b) => b.id === targetId)) return null;
  if (place === 'in' && !canNest(moving)) return null;
  const out = insertBlocks(rest, moving, targetId, place);
  return out && !sameLayout(blocks, out) ? out : null;
}

/**
 * Keyboard move: swap the picked blocks with the sibling above (-1) or below (+1), children and
 * all. Null at the edge of their level (first or last child, or first or last in the note).
 */
export function shiftBlocks(blocks: Block[], ids: string[], dir: -1 | 1): Block[] | null {
  const { heads, indices } = moveSet(blocks, ids);
  if (!heads.length) return null;
  const level = ind(blocks[heads[0]]);
  if (dir < 0) {
    let j = heads[0] - 1;
    while (j >= 0 && ind(blocks[j]) > level) j--;
    if (j < 0 || ind(blocks[j]) < level) return null;
    return dropWithin(blocks, ids, blocks[j].id, 'before');
  }
  const n = indices[indices.length - 1] + 1;
  if (n >= blocks.length || ind(blocks[n]) < level) return null;
  return dropWithin(blocks, ids, blocks[n].id, 'below');
}

/** Drag from one note to another (same doc): the new block lists of both, or null if it can't land. */
export function dropAcross(from: Block[], ids: string[], to: Block[], targetId: string, place: DropPlace): { from: Block[]; to: Block[] } | null {
  const { moving, rest } = takeBlocks(from, ids);
  if (!moving.length) return null;
  if (place === 'in' && !canNest(moving)) return null;
  const out = insertBlocks(to, moving, targetId, place);
  return out ? { from: rest, to: out } : null;
}
