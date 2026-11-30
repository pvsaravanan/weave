import { describe, expect, it, vi } from 'vitest';
import type { Block } from '@weave/model/types';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);
const { dropAcross, dropWithin, moveSet, shiftBlocks } = await import('../src/blockMove');

/** "a b >c >>d e" → blocks a, b, c (indent 1), d (indent 2), e; "*x" is a bulleted item */
const list = (spec: string): Block[] =>
  spec.split(' ').map((s) => {
    const indent = s.match(/^>*/)![0].length;
    const name = s.slice(indent);
    const bullet = name.startsWith('*');
    const id = bullet ? name.slice(1) : name;
    return { id, type: bullet ? 'bulleted' : 'paragraph', text: id, ...(indent ? { indent } : {}) } as Block;
  });
const show = (bs: Block[] | null) => bs && bs.map((b) => `${'>'.repeat(b.indent ?? 0)}${b.type === 'bulleted' ? '*' : ''}${b.id}`).join(' ');

describe('block moves', () => {
  it('picks up blocks with the blocks nested under them, once each', () => {
    const bs = list('a b >c >>d e');
    expect(moveSet(bs, ['b']).indices).toEqual([1, 2, 3]);
    expect(moveSet(bs, ['b', 'd', 'e'])).toEqual({ heads: [1, 4], indices: [1, 2, 3, 4] });
  });

  it('drops before / after a block, children coming along and taking the new level', () => {
    const bs = list('a b >c >>d e');
    expect(show(dropWithin(bs, ['b'], 'e', 'after'))).toBe('a e b >c >>d');
    expect(show(dropWithin(bs, ['e'], 'a', 'before'))).toBe('e a b >c >>d');
    // dropping onto a nested row adopts its level
    expect(show(dropWithin(bs, ['e'], 'c', 'before'))).toBe('a b >e >c >>d');
    expect(show(dropWithin(bs, ['a'], 'd', 'after'))).toBe('b >c >>d >>a e');
  });

  it('dropping below a parent row lands in front of its children, at their level', () => {
    expect(show(dropWithin(list('a b >c d'), ['d'], 'b', 'after'))).toBe('a b >d >c');
  });

  it('nests list items inside a list item (first child), but not other blocks', () => {
    const bs = list('*a *b >*c x');
    expect(show(dropWithin(bs, ['a'], 'b', 'in'))).toBe('*b >*a >*c x');
    expect(dropWithin(bs, ['x'], 'b', 'in')).toBeNull();
    expect(show(dropWithin(list('*a *b'), ['b'], 'a', 'in'))).toBe('*a >*b');
  });

  it('does nothing when dropped where it started, or onto itself or its own children', () => {
    const bs = list('a b >c d');
    expect(dropWithin(bs, ['b'], 'a', 'after')).toBeNull();
    expect(dropWithin(bs, ['b'], 'd', 'before')).toBeNull();
    expect(dropWithin(bs, ['b'], 'b', 'after')).toBeNull();
    expect(dropWithin(bs, ['b'], 'c', 'after')).toBeNull();
  });

  it('moves several blocks together, in their order', () => {
    expect(show(dropWithin(list('a b c d e'), ['b', 'd'], 'e', 'after'))).toBe('a c e b d');
  });

  it('moves up and down past whole siblings, and stops at the edge of the level', () => {
    const bs = list('a b >c >d e');
    expect(show(shiftBlocks(bs, ['e'], -1))).toBe('a e b >c >d');
    expect(show(shiftBlocks(bs, ['a'], 1))).toBe('b >c >d a e');
    expect(show(shiftBlocks(bs, ['d'], -1))).toBe('a b >d >c e');
    expect(shiftBlocks(bs, ['c'], -1)).toBeNull(); // first child
    expect(shiftBlocks(bs, ['d'], 1)).toBeNull(); // last child
    expect(shiftBlocks(bs, ['a'], -1)).toBeNull();
    expect(shiftBlocks(bs, ['e'], 1)).toBeNull();
    expect(show(shiftBlocks(bs, ['a', 'b'], 1))).toBe('e a b >c >d');
  });

  it('moves between notes', () => {
    const out = dropAcross(list('a b >c'), ['b'], list('x y'), 'x', 'after');
    expect(show(out!.from)).toBe('a');
    expect(show(out!.to)).toBe('x b >c y');
  });

  it('never changes the blocks it is given', () => {
    const bs = Object.freeze(list('a b >c d').map((b) => Object.freeze(b)));
    expect(() => dropWithin(bs as Block[], ['d'], 'b', 'after')).not.toThrow();
  });
});
