import type { Block, Doc, NoteElement } from '@weave/model/types';
import { useStore, historyBoundary, newBlock } from '@weave/store/store';
import { getNote, pageNotes } from '@weave/store/ops';
import { canNest, dropAcross, dropWithin, insertBlocks, moveSet, takeBlocks, type DropPlace } from '@weave/store/blockMove';
import { copyBlock } from '@weave/core/copy';
import { LIST_TYPES } from '@weave/store/ops';
import { animateReorder } from './reorderMotion';
import { useBlockSelection } from './blockSelection';

/**
 * Dragging blocks by their handle. The drag is tracked here (browsers hide drag data until the
 * drop), the drop line is one overlay for the whole page, and the line stays put while the
 * pointer crosses the gaps between blocks.
 */

export const BLOCK_MIME = 'weave/block';
const INDENT_PX = 26;
/** how far right of a list item's text the pointer must be to nest the blocks inside it */
const NEST_PX = 48;

interface Session {
  docId: string;
  noteId: string;
  ids: string[];
  /** the blocks being carried (with their children), for copies into other docs */
  blocks: Block[];
  els: HTMLElement[];
}

let session: Session | null = null;
export const dragSession = () => session;

/* ---------- the drop line ---------- */

let line: HTMLDivElement | null = null;

function showLine(left: number, top: number, width: number) {
  if (!line) {
    line = document.createElement('div');
    line.className = 'block-drop-line';
    document.body.appendChild(line);
  }
  line.style.transform = `translate(${Math.round(left)}px, ${Math.round(top - 1.5)}px)`;
  line.style.width = `${Math.max(24, Math.round(width))}px`;
}

export function hideDropLine() {
  line?.remove();
  line = null;
}

/* ---------- starting a drag ---------- */

const esc = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));
const blockEl = (id: string) => document.querySelector<HTMLElement>(`.block[data-block-id="${esc(id)}"]`);

function noteBlocks(docId: string, noteId: string): Block[] {
  const d = useStore.getState().docs[docId];
  return (d && getNote(d, noteId)?.blocks) ?? [];
}

/**
 * What a drag from `blockId`'s handle carries: the selected blocks if it is one of them, else the
 * blocks a text selection runs across (when it spans several), else just this block.
 */
export function draggedIds(docId: string, noteId: string, blockId: string): string[] {
  const sel = useBlockSelection.getState();
  if (sel.noteId === noteId && sel.ids.includes(blockId)) return sel.ids;
  const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
  if (range && !range.collapsed) {
    const spanned = noteBlocks(docId, noteId)
      .map((b) => b.id)
      .filter((id) => {
        const el = blockEl(id);
        return el && range.intersectsNode(el);
      });
    if (spanned.length > 1 && spanned.includes(blockId)) return spanned;
  }
  return [blockId];
}

/** A drag image built from the real blocks, at their width (the first few, then "+N more"). */
function buildPreview(els: HTMLElement[]): HTMLElement {
  const first = els[0];
  const box = document.createElement('div');
  box.className = 'block-drag-preview';
  box.style.width = `${first.getBoundingClientRect().width}px`;
  const MAX = 4;
  for (const el of els.slice(0, MAX)) {
    const c = el.cloneNode(true) as HTMLElement;
    c.classList.remove('dragging', 'block-selected');
    c.removeAttribute('data-block-id');
    c.querySelectorAll('[data-block-id]').forEach((n) => n.removeAttribute('data-block-id'));
    c.querySelectorAll('.block-gutter, iframe, video, audio').forEach((n) => n.remove());
    c.querySelectorAll('[contenteditable], [autofocus]').forEach((n) => (n.removeAttribute('contenteditable'), n.removeAttribute('autofocus')));
    c.querySelectorAll('input, textarea, button, a').forEach((n) => n.setAttribute('tabindex', '-1'));
    box.appendChild(c);
  }
  if (els.length > MAX) {
    const more = document.createElement('div');
    more.className = 'block-drag-more';
    more.textContent = `+${els.length - MAX} more`;
    box.appendChild(more);
  }
  // in the same place as the blocks so the page's styles apply; off screen until captured
  (first.parentElement ?? document.body).appendChild(box);
  return box;
}

/** Start dragging: record what's carried, set the drag image, dim the originals. */
export function startBlockDrag(e: React.DragEvent, docId: string, noteId: string, blockId: string) {
  const blocks = noteBlocks(docId, noteId);
  const ids = draggedIds(docId, noteId, blockId);
  const { indices } = moveSet(blocks, ids);
  const carried = indices.map((i) => blocks[i]);
  const els = carried.map((b) => blockEl(b.id)).filter((x): x is HTMLElement => !!x);
  session = { docId, noteId, ids, blocks: carried, els };
  e.dataTransfer.setData(BLOCK_MIME, JSON.stringify({ docId, noteId, ids }));
  e.dataTransfer.effectAllowed = 'copyMove';
  if (els.length) {
    const preview = buildPreview(els);
    const r = els[0].getBoundingClientRect();
    e.dataTransfer.setDragImage(preview, Math.max(8, Math.min(e.clientX - r.left, 40)), Math.max(8, Math.min(e.clientY - r.top, 24)));
    setTimeout(() => preview.remove(), 0);
    // dim them after the drag image is captured, so the image stays solid
    requestAnimationFrame(() => els.forEach((el) => el.classList.add('dragging')));
  }
  document.body.classList.add('block-dragging');
  document.addEventListener('dragover', onAnyDragOver, true);
}

export function endBlockDrag() {
  session?.els.forEach((el) => el.classList.remove('dragging'));
  document.querySelectorAll('.block.dragging').forEach((el) => el.classList.remove('dragging'));
  document.body.classList.remove('block-dragging');
  document.removeEventListener('dragover', onAnyDragOver, true);
  hideDropLine();
  pending = null;
  session = null;
}

/** Outside a note (and not over a doc in the sidebar), there's nowhere to drop: hide the line. */
function onAnyDragOver(e: DragEvent) {
  const t = e.target as Element | null;
  if (!t?.closest?.('.note-editor, [data-doc-drop]')) {
    hideDropLine();
    pending = null;
  }
}

/* ---------- over a note ---------- */

interface Target {
  docId: string;
  noteId: string;
  targetId: string;
  place: DropPlace;
}
let pending: Target | null = null;

/** The block row under (or nearest to, in the gaps) the pointer: one of the note's own blocks. */
function rowAt(noteEl: HTMLElement, y: number): HTMLElement | null {
  const rows = [...noteEl.querySelectorAll<HTMLElement>(':scope > .block[data-block-id]')];
  if (!rows.length) return null;
  return rows.find((r) => r.getBoundingClientRect().bottom > y) ?? rows[rows.length - 1];
}

/** What a drop here would do (null: nothing, e.g. back where it started). */
function resolve(docId: string, noteId: string, targetId: string, place: DropPlace): { level: number } | null {
  if (!session) return null;
  const to = noteBlocks(docId, noteId);
  if (session.docId === docId && session.noteId === noteId) {
    const out = dropWithin(to, session.ids, targetId, place);
    if (!out) return null;
    return { level: out.find((b) => b.id === session!.blocks[0].id)?.indent ?? 0 };
  }
  // into another note or doc: never onto the blocks being carried
  if (session.blocks.some((b) => b.id === targetId)) return null;
  if (place === 'in' && !canNest(session.blocks)) return null;
  const out = insertBlocks(to, session.blocks, targetId, place);
  return out ? { level: out.find((b) => b.id === session!.blocks[0].id)?.indent ?? 0 } : null;
}

/** dragover on a note: pick the row and side, show the line. Returns whether this note takes the drag. */
export function blockDragOver(e: React.DragEvent<HTMLElement>, docId: string, noteId: string): boolean {
  if (!session || !e.dataTransfer.types.includes(BLOCK_MIME)) return false;
  e.preventDefault();
  e.stopPropagation(); // an inner note (e.g. a record's doc in a sheet) takes it, not the page around it
  const row = rowAt(e.currentTarget, e.clientY);
  const block = row ? noteBlocks(docId, noteId).find((b) => b.id === row.dataset.blockId) : undefined;
  if (!row || !block) {
    hideDropLine();
    pending = null;
    return true;
  }
  const r = row.getBoundingClientRect();
  const k = row.offsetWidth ? r.width / row.offsetWidth || 1 : 1; // the canvas may be zoomed
  const textLeft = r.left + (block.indent ?? 0) * INDENT_PX * k;
  let place: DropPlace = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  if (place === 'after' && LIST_TYPES.has(block.type) && e.clientX > textLeft + NEST_PX * k && canNest(session.blocks)) place = 'in';
  const hit = resolve(docId, noteId, block.id, place);
  if (!hit) {
    e.dataTransfer.dropEffect = 'none';
    hideDropLine();
    pending = null;
    return true;
  }
  e.dataTransfer.dropEffect = session.docId === docId ? 'move' : 'copy';
  pending = { docId, noteId, targetId: block.id, place };
  const left = r.left + hit.level * INDENT_PX * k;
  showLine(left, place === 'before' ? r.top : r.bottom, r.right - left);
  return true;
}

/** drop on a note: move (same doc) or copy (another doc) the carried blocks. */
export function blockDrop(e: React.DragEvent<HTMLElement>, docId: string, noteId: string): boolean {
  if (!e.dataTransfer.types.includes(BLOCK_MIME)) return false;
  e.preventDefault();
  e.stopPropagation();
  const s = session;
  const t = pending;
  hideDropLine();
  if (!s || !t || t.docId !== docId || t.noteId !== noteId) return true;
  const moved = s.blocks.map((b) => b.id);
  s.els.forEach((el) => el.classList.remove('dragging'));
  if (s.docId === docId) {
    const store = useStore.getState();
    const apply = () =>
      store.updateDoc(docId, (d) => {
        if (s.noteId === noteId) {
          const n = getNote(d, noteId);
          const out = n && dropWithin(n.blocks, s.ids, t.targetId, t.place);
          if (n && out) n.blocks = out;
          return;
        }
        const from = getNote(d, s.noteId);
        const to = getNote(d, noteId);
        const out = from && to && dropAcross(from.blocks, s.ids, to.blocks, t.targetId, t.place);
        if (!from || !to || !out) return;
        from.blocks = out.from.length ? out.from : [newBlock()];
        to.blocks = out.to;
      });
    historyBoundary(docId);
    animateReorder(moved, apply);
  } else {
    const copies = s.blocks.map(copyBlock);
    historyBoundary(docId);
    useStore.getState().updateDoc(docId, (d) => {
      const n = getNote(d, noteId);
      const out = n && insertBlocks(n.blocks, copies, t.targetId, t.place);
      if (n && out) n.blocks = out;
    });
  }
  useBlockSelection.setState({ docId: null, noteId: null, ids: [], anchor: null, focus: null });
  return true;
}

/* ---------- onto a doc elsewhere (e.g. in the sidebar) ---------- */

/** Whether the blocks being dragged can be dropped on doc `docId` as a copy. */
export function canCopyToDoc(docId: string): boolean {
  return !!session && session.docId !== docId && !useStore.getState().docs[docId]?.trashed;
}

/**
 * Copy the dragged blocks (with new ids) to the end of another doc. Returns how many top-level
 * blocks were copied (0 if none).
 */
export function copyDraggedToDoc(docId: string): number {
  const s = session;
  if (!s || !canCopyToDoc(docId)) return 0;
  const doc = useStore.getState().docs[docId];
  const note: NoteElement | undefined = pageNotes(doc as Doc).at(-1) ?? (doc.elements.find((e) => e.type === 'note') as NoteElement | undefined);
  const { moving } = takeBlocks(noteBlocks(s.docId, s.noteId), s.ids);
  const top = Math.min(...moving.map((b) => b.indent ?? 0));
  const copies = moving.map((b) => {
    const c = copyBlock(b);
    const n = (b.indent ?? 0) - top;
    if (n) c.indent = n;
    else delete c.indent;
    return c;
  });
  historyBoundary(docId);
  useStore.getState().updateDoc(docId, (d) => {
    const n = note ? getNote(d, note.id) : undefined;
    if (!n) return;
    // replace a lone empty line rather than leave it above the copied blocks
    const last = n.blocks.at(-1);
    if (n.blocks.length === 1 && last?.type === 'paragraph' && !last.text) n.blocks = copies;
    else n.blocks.push(...copies);
  });
  return moveSet(noteBlocks(s.docId, s.noteId), s.ids).heads.length;
}
