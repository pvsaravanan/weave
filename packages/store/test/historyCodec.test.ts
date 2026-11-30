import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import type { Doc } from '@weave/model/types';
import { decodeHistory, encodeHistory, type HistoryLike } from '../src/historyCodec';

function baseDoc(): Doc {
  const big = 'x'.repeat(5000);
  return {
    id: 'd1', workspaceId: 'w', title: 'T0', mode: 'page', createdAt: 1, updatedAt: 1, trashed: false, favorite: false, tags: [],
    elements: [
      { id: 'n1', type: 'note', x: 0, y: 0, w: 1, h: 1, background: '', inPage: true, blocks: [
        { id: 'b1', type: 'paragraph', text: big },
        { id: 'b2', type: 'paragraph', text: 'small' },
      ] },
      { id: 's1', type: 'shape', shape: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '', stroke: '', strokeWidth: 1, text: '', textColor: '', fontSize: 12 },
    ],
  };
}

describe('history codec', () => {
  it('round-trips steps, transaction tags and redo stacks', () => {
    const d0 = baseDoc();
    const d1 = produce(d0, (d) => void (d.title = 'T1'));
    const d2 = produce(d1, (d) => void ((d.elements[0] as { blocks: { text: string }[] }).blocks[1].text = 'edited'));
    const h = new Map<string, HistoryLike>([['d1', { past: [{ doc: d0 }, { doc: d1, txn: 'tx' }], future: [{ doc: d2 }] }]]);
    const out = decodeHistory(encodeHistory(h)).get('d1')!;
    expect(out.past.map((s) => s.doc.title)).toEqual(['T0', 'T1']);
    expect(out.past[1].txn).toBe('tx');
    expect(out.future[0].doc).toEqual(d2);
    expect(out.past[0].doc).toEqual(d0);
  });

  it('stores shared (unchanged) blocks once and restores the sharing', () => {
    const snaps: Doc[] = [baseDoc()];
    for (let i = 1; i <= 50; i++) snaps.push(produce(snaps[i - 1], (d) => void ((d.elements[0] as { blocks: { text: string }[] }).blocks[1].text = `edit ${i}`)));
    const h = new Map<string, HistoryLike>([['d1', { past: snaps.map((doc) => ({ doc })), future: [] }]]);
    const json = encodeHistory(h);
    // 51 snapshots each holding a 5 KB block: the naive encoding repeats it 51 times
    const naive = JSON.stringify(snaps).length;
    expect(naive).toBeGreaterThan(250_000);
    expect(json.length).toBeLessThan(naive / 10);
    const back = decodeHistory(json).get('d1')!;
    const big = (s: { doc: Doc }) => (s.doc.elements[0] as { blocks: object[] }).blocks[0];
    expect(big(back.past[0])).toBe(big(back.past[50])); // same object, like Immer's sharing
    expect(back.past[50].doc).toEqual(snaps[50]);
  });

  it('keeps only the most recent steps and shrinks to fit a size budget', () => {
    const snaps: Doc[] = [baseDoc()];
    for (let i = 1; i < 30; i++) snaps.push(produce(snaps[i - 1], (d) => void ((d.elements[0] as { blocks: { text: string }[] }).blocks[0].text = `${i}`.repeat(3000))));
    const h = new Map<string, HistoryLike>([['d1', { past: snaps.map((doc) => ({ doc })), future: [] }]]);
    const limited = decodeHistory(encodeHistory(h, 10)).get('d1')!;
    expect(limited.past).toHaveLength(10);
    expect(limited.past[9].doc).toEqual(snaps[29]);
    const tiny = encodeHistory(h, 100, 40_000);
    expect(tiny.length).toBeLessThanOrEqual(40_000);
    expect(decodeHistory(tiny).get('d1')!.past.at(-1)!.doc).toEqual(snaps[29]);
    expect(decodeHistory(encodeHistory(h, 100, 10)).get('d1')).toBeUndefined(); // nothing fits → empty
  });

  it('drops histories of docs that no longer exist and ignores bad data', () => {
    const h = new Map<string, HistoryLike>([['gone', { past: [{ doc: baseDoc() }], future: [] }]]);
    expect(decodeHistory(encodeHistory(h), () => false).size).toBe(0);
    expect(decodeHistory('not json').size).toBe(0);
    expect(decodeHistory('{"v":9}').size).toBe(0);
  });
});
