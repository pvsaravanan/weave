import { useMemo } from 'react';
import type { NoteElement } from '@weave/model/types';
import { useStore, newBlock } from '@weave/store/store';
import { blockOps } from '@weave/store/ops';
import { BlockView } from './Block';
import { focusBlock } from './caret';
import { blockDragOver, blockDrop } from './blockDrag';

export function NoteEditor({ docId, noteId, readOnly }: { docId: string; noteId: string; readOnly?: boolean }) {
  const blocks = useStore(
    (s) => (s.docs[docId]?.elements.find((e) => e.id === noteId) as NoteElement | undefined)?.blocks,
  );

  const numbers = useMemo(() => {
    const out: number[] = [];
    const counters: number[] = [];
    (blocks ?? []).forEach((b, i) => {
      const lvl = b.indent ?? 0;
      if (b.type === 'numbered') {
        counters.length = lvl + 1;
        counters[lvl] = (counters[lvl] ?? 0) + 1;
        out[i] = counters[lvl];
      } else {
        // a non-list block at or above this level resets numbering
        counters.length = Math.min(counters.length, lvl);
      }
    });
    return out;
  }, [blocks]);

  if (!blocks) return null;

  return (
    <div
      className="note-editor"
      data-note-id={noteId}
      onDragOver={readOnly ? undefined : (e) => void blockDragOver(e, docId, noteId)}
      onDrop={readOnly ? undefined : (e) => void blockDrop(e, docId, noteId)}
    >
      {blocks.map((b, i) => (
        <BlockView key={b.id} docId={docId} noteId={noteId} block={b} number={numbers[i]} readOnly={readOnly} />
      ))}
      {!readOnly && (
        <div
          className="note-tail"
          onMouseDown={(e) => {
            e.preventDefault();
            const last = blocks[blocks.length - 1];
            if (last && last.type === 'paragraph' && !last.text) focusBlock(last.id, 'end');
            else {
              const id = blockOps(docId, noteId).insertAfter(last?.id ?? null, newBlock());
              focusBlock(id, 'start');
            }
          }}
        />
      )}
    </div>
  );
}
