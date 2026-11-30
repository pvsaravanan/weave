import type { Block, Doc, NoteElement, SurfaceElement } from '@weave/model/types';
import { current } from 'immer';
import { useStore, newBlock } from './store';
import { copyBlock } from '@weave/core/copy';
import { pageNotes as pageNotesOf } from '@weave/model/pageNotes';

export const TEXT_TYPES = new Set<Block['type']>([
  'paragraph',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'bulleted',
  'numbered',
  'todo',
  'quote',
  'callout',
]);
export const LIST_TYPES = new Set<Block['type']>(['bulleted', 'numbered', 'todo']);

export function getNote(d: Doc, noteId: string): NoteElement | undefined {
  const n = d.elements.find((e) => e.id === noteId);
  return n?.type === 'note' ? n : undefined;
}

export { pageNotes } from '@weave/model/pageNotes';

export function blockOps(docId: string, noteId: string) {
  const { updateDoc } = useStore.getState();
  const withNote = (fn: (n: NoteElement, d: Doc) => void, history = true) =>
    updateDoc(
      docId,
      (d) => {
        const n = getNote(d, noteId);
        if (n) fn(n, d);
      },
      { history },
    );
  const idx = (n: NoteElement, id: string) => n.blocks.findIndex((b) => b.id === id);

  return {
    update(blockId: string, patch: Partial<Block>, history = true) {
      withNote((n) => {
        const b = n.blocks.find((x) => x.id === blockId);
        if (b) Object.assign(b, patch);
      }, history);
    },
    /** Mutate a block in place (Immer draft), e.g. nested database edits. */
    mutate(blockId: string, fn: (b: Block) => void, history = true) {
      withNote((n) => {
        const b = n.blocks.find((x) => x.id === blockId);
        if (b) fn(b);
      }, history);
    },
    insertAfter(blockId: string | null, block: Block = newBlock()) {
      withNote((n) => {
        const i = blockId ? idx(n, blockId) : -1;
        n.blocks.splice(i + 1, 0, block);
      });
      return block.id;
    },
    insertManyAfter(blockId: string | null, blocks: Block[]) {
      withNote((n) => {
        n.blocks.splice((blockId ? idx(n, blockId) : -1) + 1, 0, ...blocks);
      });
    },
    remove(blockId: string) {
      withNote((n) => {
        const i = idx(n, blockId);
        if (i >= 0) n.blocks.splice(i, 1);
        if (!n.blocks.length) n.blocks.push(newBlock());
      });
    },
    move(blockId: string, delta: number) {
      withNote((n) => {
        const i = idx(n, blockId);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= n.blocks.length) return;
        const [b] = n.blocks.splice(i, 1);
        n.blocks.splice(j, 0, b);
      });
    },
    moveTo(blockId: string, beforeId: string | null) {
      withNote((n) => {
        const i = idx(n, blockId);
        if (i < 0) return;
        const [b] = n.blocks.splice(i, 1);
        const j = beforeId ? idx(n, beforeId) : n.blocks.length;
        n.blocks.splice(j < 0 ? n.blocks.length : j, 0, b);
      });
    },
    duplicate(blockId: string) {
      withNote((n) => {
        const i = idx(n, blockId);
        if (i < 0) return;
        // current() reads the draft as a plain object (row docs / two-way links aren't shared with the copy)
        n.blocks.splice(i + 1, 0, copyBlock(current(n.blocks[i])));
      });
    },
    /**
     * Backspace at the start of a block. Merges into a previous text block and returns the id to
     * focus. A previous divider is removed; other rich blocks (image, table, database…) are never
     * deleted this way — an empty current line is dropped instead, otherwise nothing changes (null).
     */
    mergeUp(blockId: string): string | null {
      let target: string | null = null;
      withNote((n) => {
        const i = idx(n, blockId);
        if (i <= 0) return;
        const prev = n.blocks[i - 1];
        const cur = n.blocks[i];
        if (!TEXT_TYPES.has(prev.type)) {
          if (prev.type === 'divider') {
            n.blocks.splice(i - 1, 1);
            target = cur.id;
          } else if (!cur.text) {
            n.blocks.splice(i, 1);
            target = prev.id;
          }
          return;
        }
        prev.text = (prev.text ?? '') + (cur.text ?? '');
        n.blocks.splice(i, 1);
        target = prev.id;
      });
      return target;
    },
  };
}

export function elementOps(docId: string) {
  const { updateDoc } = useStore.getState();
  return {
    add(el: SurfaceElement) {
      updateDoc(docId, (d) => {
        d.elements.push(el);
      });
    },
    patch(id: string, patch: Partial<SurfaceElement>, history = true) {
      updateDoc(
        docId,
        (d) => {
          const e = d.elements.find((x) => x.id === id);
          if (e) Object.assign(e, patch);
        },
        { history, touch: history },
      );
    },
    remove(ids: string[]) {
      const set = new Set(ids);
      updateDoc(docId, (d) => {
        d.elements = d.elements.filter((e) => !set.has(e.id));
        // detach connectors that pointed at removed elements
        for (const e of d.elements) {
          if (e.type !== 'connector') continue;
          if (e.source.id && set.has(e.source.id)) e.source = { x: e.source.x, y: e.source.y };
          if (e.target.id && set.has(e.target.id)) e.target = { x: e.target.x, y: e.target.y };
        }
        if (!d.elements.some((e) => e.type === 'note')) {
          // a doc always keeps at least one note so page mode has somewhere to write
          d.elements.unshift({
            id: newBlock().id,
            type: 'note',
            x: 0,
            y: 0,
            w: 720,
            h: 120,
            background: 'var(--note-white)',
            inPage: true,
            blocks: [newBlock()],
          });
        }
      });
    },
    /** Move an in-page note one section earlier (-1) or later (+1) in page mode. Canvas z-order is untouched. */
    movePageSection(noteId: string, delta: -1 | 1) {
      const doc = useStore.getState().docs[docId];
      if (!doc) return;
      const order = pageNotesOf(doc).map((n) => n.id);
      const i = order.indexOf(noteId);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      updateDoc(docId, (d) => void (d.pageOrder = order));
    },
    reorder(ids: string[], where: 'front' | 'back' | 'forward' | 'backward') {
      const set = new Set(ids);
      updateDoc(docId, (d) => {
        // z-order is about to stop matching page order: pin the page order as it is now
        d.pageOrder ??= pageNotesOf(d).map((n) => n.id);
        const sel = d.elements.filter((e) => set.has(e.id));
        const rest = d.elements.filter((e) => !set.has(e.id));
        if (where === 'front') d.elements = [...rest, ...sel];
        else if (where === 'back') d.elements = [...sel, ...rest];
        else {
          const arr = d.elements.slice();
          const order = where === 'forward' ? [...arr.keys()].reverse() : [...arr.keys()];
          for (const i of order) {
            const j = where === 'forward' ? i + 1 : i - 1;
            if (!set.has(arr[i].id) || j < 0 || j >= arr.length || set.has(arr[j].id)) continue;
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          d.elements = arr;
        }
      });
    },
  };
}
