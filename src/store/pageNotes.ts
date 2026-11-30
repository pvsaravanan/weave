import type { Doc, NoteElement } from './types';

/**
 * The notes that make up page mode, in page order. Page order is the notes' order among the
 * doc's elements until the canvas z-order is first changed; from then on it is `doc.pageOrder`, so
 * bringing a note to the front on the whiteboard doesn't move its section in the page.
 * Notes missing from `pageOrder` (added since) follow, in element order.
 */
export function pageNotes(d: Doc): NoteElement[] {
  const notes = d.elements.filter((e): e is NoteElement => e.type === 'note' && e.inPage);
  if (!d.pageOrder?.length) return notes;
  const pos = new Map(d.pageOrder.map((id, i) => [id, i]));
  return notes
    .map((n, i) => ({ n, i, p: pos.get(n.id) }))
    .sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity) || a.i - b.i)
    .map((x) => x.n);
}
