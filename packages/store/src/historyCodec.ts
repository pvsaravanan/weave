import type { Block, Doc, SurfaceElement } from '@weave/model/types';

/**
 * Compact (de)serialization of undo history.
 *
 * Every undo step holds a full snapshot of its doc, but Immer shares unchanged objects between
 * versions, so consecutive snapshots are mostly the *same* block / element objects. The encoder
 * stores each distinct doc, element and block object once in a pool and refers to it by index;
 * the decoder rebuilds the objects with the same sharing.
 */

export interface StepLike {
  doc: Doc;
  txn?: string;
}
export interface HistoryLike {
  past: StepLike[];
  future: StepLike[];
}

type PBlock = Block;
type PElement = Omit<SurfaceElement, 'blocks'> & { blocks?: number[] };
type PDoc = Omit<Doc, 'elements'> & { elements: number[] };
interface PStep {
  d: number;
  t?: string;
}
export interface PersistedHistory {
  v: 1;
  blocks: PBlock[];
  elements: PElement[];
  docs: PDoc[];
  hist: Record<string, { past: PStep[]; future: PStep[] }>;
}

/** Default upper bound on the serialized size (characters) before older steps are dropped. */
export const MAX_HISTORY_CHARS = 20_000_000;

function encodeOnce(histories: Map<string, HistoryLike>, perDoc: number): PersistedHistory {
  const blocks: PBlock[] = [];
  const elements: PElement[] = [];
  const docs: PDoc[] = [];
  const bIdx = new Map<object, number>();
  const eIdx = new Map<object, number>();
  const dIdx = new Map<object, number>();
  const block = (b: Block) => {
    let i = bIdx.get(b);
    if (i === undefined) bIdx.set(b, (i = blocks.push(b) - 1));
    return i;
  };
  const element = (e: SurfaceElement) => {
    let i = eIdx.get(e);
    if (i === undefined) {
      const pe = (e.type === 'note' ? { ...e, blocks: e.blocks.map(block) } : e) as PElement;
      eIdx.set(e, (i = elements.push(pe) - 1));
    }
    return i;
  };
  const doc = (d: Doc) => {
    let i = dIdx.get(d);
    if (i === undefined) dIdx.set(d, (i = docs.push({ ...d, elements: d.elements.map(element) }) - 1));
    return i;
  };
  const step = (s: StepLike): PStep => (s.txn ? { d: doc(s.doc), t: s.txn } : { d: doc(s.doc) });
  const hist: PersistedHistory['hist'] = {};
  for (const [id, h] of histories) {
    // keep the most recent steps: the end of `past` and the end of `future` (next redo)
    const last = (a: StepLike[]) => (perDoc > 0 ? a.slice(-perDoc) : []); // note: slice(-0) would keep everything
    const past = last(h.past);
    const future = last(h.future);
    if (!past.length && !future.length) continue;
    hist[id] = { past: past.map(step), future: future.map(step) };
  }
  return { v: 1, blocks, elements, docs, hist };
}

/**
 * Serialize histories, keeping at most `perDoc` steps each way per doc and shrinking that until
 * the result fits in `maxChars`.
 */
export function encodeHistory(histories: Map<string, HistoryLike>, perDoc = 100, maxChars = MAX_HISTORY_CHARS): string {
  let n = perDoc;
  for (;;) {
    const json = JSON.stringify(encodeOnce(histories, n));
    if (json.length <= maxChars || n === 0) return json;
    n = n > 1 ? Math.floor(n / 2) : 0;
  }
}

/** Rebuild histories. Docs that no longer exist (per `keep`) are dropped. */
export function decodeHistory(json: string, keep: (docId: string) => boolean = () => true): Map<string, HistoryLike> {
  const out = new Map<string, HistoryLike>();
  let data: PersistedHistory;
  try {
    data = JSON.parse(json);
  } catch {
    return out;
  }
  if (data?.v !== 1) return out;
  const eCache = new Map<number, SurfaceElement>();
  const dCache = new Map<number, Doc>();
  const element = (i: number): SurfaceElement => {
    let e = eCache.get(i);
    if (!e) {
      const pe = data.elements[i];
      e = (pe.type === 'note' ? { ...pe, blocks: (pe.blocks ?? []).map((b) => data.blocks[b]) } : pe) as SurfaceElement;
      eCache.set(i, e);
    }
    return e;
  };
  const doc = (i: number): Doc => {
    let d = dCache.get(i);
    if (!d) {
      const pd = data.docs[i];
      d = { ...pd, elements: pd.elements.map(element) };
      dCache.set(i, d);
    }
    return d;
  };
  const step = (s: PStep): StepLike => (s.t ? { doc: doc(s.d), txn: s.t } : { doc: doc(s.d) });
  for (const [id, h] of Object.entries(data.hist ?? {})) {
    if (!keep(id)) continue;
    out.set(id, { past: h.past.map(step), future: h.future.map(step) });
  }
  return out;
}
