import { useEffect } from 'react';
import { create } from 'zustand';
import type { Block, NoteElement } from '@weave/model/types';
import { useStore, historyBoundary, newBlock } from '@weave/store/store';
import { getNote } from '@weave/store/ops';
import { shiftBlocks } from '@weave/store/blockMove';
import { focusBlock } from './caret';
import { animateReorder } from './reorderMotion';

/**
 * Whole blocks picked as a group (Escape in a block, Shift-click / ⌘-click on drag handles,
 * Shift+↑/↓ from there). The group can be dragged, moved with ⌘⇧↑/↓, or deleted.
 */
interface BlockSelection {
  docId: string | null;
  noteId: string | null;
  ids: string[];
  /** the block a Shift-extension starts from */
  anchor: string | null;
  /** the end that ↑/↓ and Shift+↑/↓ move */
  focus: string | null;
}

export const useBlockSelection = create<BlockSelection>(() => ({ docId: null, noteId: null, ids: [], anchor: null, focus: null }));

export const useIsBlockSelected = (noteId: string, id: string) => useBlockSelection((s) => s.noteId === noteId && s.ids.includes(id));

function noteBlocks(docId: string, noteId: string): Block[] {
  const d = useStore.getState().docs[docId];
  return (d && getNote(d, noteId)?.blocks) ?? [];
}

export function selectBlocks(docId: string, noteId: string, ids: string[], anchor: string | null = ids[0] ?? null, focus: string | null = ids.at(-1) ?? null) {
  useBlockSelection.setState({ docId, noteId, ids, anchor, focus });
  // a block selection replaces the text caret, so typing doesn't go into a block underneath
  (document.activeElement as HTMLElement | null)?.blur?.();
  window.getSelection()?.removeAllRanges();
}

export function clearBlockSelection() {
  if (useBlockSelection.getState().ids.length) useBlockSelection.setState({ docId: null, noteId: null, ids: [], anchor: null, focus: null });
}

/** Shift-click: everything from the anchor to `id` (in the same note); otherwise just `id`. */
export function extendBlockSelection(docId: string, noteId: string, id: string) {
  const s = useBlockSelection.getState();
  const blocks = noteBlocks(docId, noteId);
  const a = s.noteId === noteId && s.anchor ? blocks.findIndex((b) => b.id === s.anchor) : -1;
  const b = blocks.findIndex((x) => x.id === id);
  if (a < 0 || b < 0) return selectBlocks(docId, noteId, [id]);
  const [lo, hi] = a < b ? [a, b] : [b, a];
  selectBlocks(
    docId,
    noteId,
    blocks.slice(lo, hi + 1).map((x) => x.id),
    s.anchor,
    id,
  );
}

/** ⌘-click: add or remove one block. */
export function toggleBlockSelection(docId: string, noteId: string, id: string) {
  const s = useBlockSelection.getState();
  if (s.noteId !== noteId) return selectBlocks(docId, noteId, [id]);
  const blocks = noteBlocks(docId, noteId);
  const set = new Set(s.ids);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  const ids = blocks.filter((b) => set.has(b.id)).map((b) => b.id);
  if (!ids.length) return clearBlockSelection();
  selectBlocks(docId, noteId, ids, id, id);
}

/**
 * Move blocks one place up or down among their siblings (⌘⇧↑/↓ or ⌘⌥↑/↓), children and all.
 * Returns whether anything moved.
 */
export function moveBlocksBy(docId: string, noteId: string, ids: string[], dir: -1 | 1, animate = false): boolean {
  const next = shiftBlocks(noteBlocks(docId, noteId), ids, dir);
  if (!next) return false;
  const apply = () =>
    useStore.getState().updateDoc(docId, (d) => {
      const n = d.elements.find((e) => e.id === noteId) as NoteElement | undefined;
      if (n?.type === 'note') n.blocks = next;
    });
  historyBoundary(docId);
  if (animate) animateReorder(ids, apply);
  else apply();
  return true;
}

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;
/** ⌘⇧↑/↓ or ⌘⌥↑/↓ */
export const isMoveKey = (e: KeyboardEvent | React.KeyboardEvent) =>
  (e.metaKey || e.ctrlKey) && (e.shiftKey || e.altKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown');

/** Keyboard handling while blocks are selected (no text caret). Mount once. */
export function useBlockSelectionKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useBlockSelection.getState();
      // a key a block already handled (e.g. the Escape that just selected it) isn't for us
      if (e.defaultPrevented || !s.ids.length || !s.docId || !s.noteId) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.isContentEditable || active.getAttribute('contenteditable') === 'true' || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
      const { docId, noteId } = s;
      const blocks = noteBlocks(docId, noteId);
      if (isMoveKey(e)) {
        e.preventDefault();
        moveBlocksBy(docId, noteId, s.ids, e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        clearBlockSelection();
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const at = blocks.findIndex((b) => b.id === s.focus);
        const to = blocks[Math.max(0, Math.min(blocks.length - 1, at + (e.key === 'ArrowUp' ? -1 : 1)))];
        if (!to) return;
        if (e.shiftKey) extendBlockSelection(docId, noteId, to.id);
        else selectBlocks(docId, noteId, [to.id]);
        document.querySelector(`[data-block-id="${to.id}"]`)?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        const gone = new Set(s.ids);
        const i = blocks.findIndex((b) => gone.has(b.id));
        const keep = blocks.filter((b) => !gone.has(b.id));
        historyBoundary(docId);
        useStore.getState().updateDoc(docId, (d) => {
          const n = getNote(d, noteId);
          if (!n) return;
          n.blocks = keep.length ? keep : [newBlock()];
        });
        clearBlockSelection();
        const after = noteBlocks(docId, noteId);
        const target = after[Math.max(0, Math.min(after.length - 1, i - 1))];
        if (target) focusBlock(target.id, 'end');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const id = s.focus ?? s.ids[0];
        clearBlockSelection();
        focusBlock(id, 'end');
        return;
      }
      if (isMod(e) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectBlocks(
          docId,
          noteId,
          blocks.map((b) => b.id),
        );
      }
    };
    // clicking anywhere but a drag handle (which extends or toggles the group) ends the selection
    const onDown = (e: PointerEvent) => {
      if (!useBlockSelection.getState().ids.length) return;
      if ((e.target as Element | null)?.closest?.('.drag-handle')) return;
      clearBlockSelection();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, []);
}
