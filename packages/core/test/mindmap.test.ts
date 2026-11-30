import { describe, expect, it } from 'vitest';
import type { MindNode } from '@weave/model/types';
import { addChild, addSibling, layoutMindmap, nodeSize, removeNode, reparent } from '../src/mindmap';

const n = (id: string, children: MindNode[] = [], collapsed?: boolean): MindNode => ({ id, text: id, children, ...(collapsed ? { collapsed } : {}) });
const tree = () => n('root', [n('a', [n('a1'), n('a2')]), n('b'), n('c')]);

describe('mind map layout', () => {
  it('grows to the right by default: children right of their parent, stacked without overlap', () => {
    const { nodes } = layoutMindmap(tree(), 'right');
    const by = new Map(nodes.map((x) => [x.id, x]));
    const root = by.get('root')!;
    for (const id of ['a', 'b', 'c']) expect(by.get(id)!.x).toBeGreaterThan(root.x + root.w);
    expect(by.get('a1')!.x).toBeGreaterThan(by.get('a')!.x + by.get('a')!.w);
    const kids = ['a', 'b', 'c'].map((id) => by.get(id)!);
    for (let i = 1; i < kids.length; i++) expect(kids[i].y).toBeGreaterThanOrEqual(kids[i - 1].y + kids[i - 1].h);
    expect(by.get('a2')!.branch).toBe(0);
    expect(by.get('c')!.branch).toBe(2);
  });

  it('left and balance put branches on the other side', () => {
    const left = layoutMindmap(tree(), 'left').nodes;
    expect(left.find((x) => x.id === 'a')!.x).toBeLessThan(0);
    const bal = layoutMindmap(tree(), 'balance').nodes;
    expect(bal.find((x) => x.id === 'a')!.side).toBe(1);
    expect(bal.find((x) => x.id === 'b')!.side).toBe(-1);
    expect(bal.find((x) => x.id === 'b')!.x + bal.find((x) => x.id === 'b')!.w).toBeLessThan(0);
  });

  it('hides what is under a collapsed node, but counts it', () => {
    const { nodes } = layoutMindmap(n('root', [n('a', [n('a1')], true)]), 'right');
    expect(nodes.map((x) => x.id)).toEqual(['root', 'a']);
    expect(nodes[1]).toMatchObject({ collapsed: true, childCount: 1 });
  });

  it('sizes nodes from their text, wrapping long text', () => {
    expect(nodeSize('Hi', 1).w).toBeLessThan(nodeSize('A much longer topic name', 1).w);
    const long = nodeSize('x'.repeat(200), 2);
    expect(long.w).toBeLessThanOrEqual(240);
    expect(long.h).toBeGreaterThan(nodeSize('x', 2).h * 2);
  });
});

describe('mind map edits', () => {
  it('adds children and siblings, and removes nodes, without changing the tree given', () => {
    const t = tree();
    const t2 = addChild(t, 'b', n('b1'));
    expect(t2.children[1].children.map((x) => x.id)).toEqual(['b1']);
    expect(t.children[1].children).toEqual([]);
    expect(addSibling(t, 'a', n('ab')).children.map((x) => x.id)).toEqual(['a', 'ab', 'b', 'c']);
    expect(addSibling(t, 'root', n('x')).children.map((x) => x.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(removeNode(t, 'a').children.map((x) => x.id)).toEqual(['b', 'c']);
    expect(removeNode(t, 'root')).toBe(t);
  });

  it('moves a subtree under another node, never into itself', () => {
    const t = tree();
    const moved = reparent(t, 'a', 'c')!;
    expect(moved.children.map((x) => x.id)).toEqual(['b', 'c']);
    expect(moved.children[1].children[0].children.map((x) => x.id)).toEqual(['a1', 'a2']);
    expect(reparent(t, 'a', 'a1')).toBeNull();
    expect(reparent(t, 'root', 'a')).toBeNull();
    expect(reparent(t, 'a1', 'a')).toBeNull(); // already there
  });
});

describe('importing mind maps', () => {
  const shape = (n: MindNode): unknown => ({ t: n.text, c: n.children.map(shape), ...(n.collapsed ? { f: true } : {}) });

  it('reads FreeMind files, folded branches included', async () => {
    const { parseMindmapFile } = await import('../src/mindmap');
    const mm = `<map version="1.0.1"><node TEXT="Trip"><node TEXT="Packing" FOLDED="true"><node TEXT="Passport"/></node><node><richcontent TYPE="NODE"><html><body><p>Booking  <b>flights</b></p></body></html></richcontent></node></node></map>`;
    expect(shape(parseMindmapFile(mm)!)).toEqual({
      t: 'Trip',
      c: [
        { t: 'Packing', c: [{ t: 'Passport', c: [] }], f: true },
        { t: 'Booking flights', c: [] },
      ],
    });
  });

  it('reads OPML outlines; several top outlines hang off the title', async () => {
    const { parseMindmapFile } = await import('../src/mindmap');
    const one = `<opml version="2.0"><body><outline text="Plan"><outline text="A"/><outline title="B"/></outline></body></opml>`;
    expect(shape(parseMindmapFile(one)!)).toEqual({
      t: 'Plan',
      c: [
        { t: 'A', c: [] },
        { t: 'B', c: [] },
      ],
    });
    const many = `<opml version="2.0"><head><title>Notes</title></head><body><outline text="X"/><outline text="Y"/></body></opml>`;
    expect(shape(parseMindmapFile(many)!)).toEqual({
      t: 'Notes',
      c: [
        { t: 'X', c: [] },
        { t: 'Y', c: [] },
      ],
    });
  });

  it('turns down anything else', async () => {
    const { parseMindmapFile } = await import('../src/mindmap');
    expect(parseMindmapFile('<html><body>hi</body></html>')).toBeNull();
    expect(parseMindmapFile('not xml at all <<')).toBeNull();
    expect(parseMindmapFile('<opml><body></body></opml>')).toBeNull();
  });
});
