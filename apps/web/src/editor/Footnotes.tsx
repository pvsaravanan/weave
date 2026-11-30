import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Trash2 } from 'lucide-react';
import type { Doc } from '@weave/model/types';
import { pageNotes } from '@weave/model/pageNotes';
import { Popover } from '../components/ui';

/**
 * Footnotes are inline atoms (<span class="footnote-ref" data-note="…">) in rich text. The note
 * text is stored on the span; the number is drawn from its position in the page, so it is never
 * saved and renumbers itself when footnotes are added, moved or removed.
 */

/** Number every footnote under `root` in reading order (1, 2, 3…). */
export function numberFootnotes(root: ParentNode | null) {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('.footnote-ref').forEach((ref, i) => {
    // only the content is drawn: attributes on the span itself would be saved with the doc
    const label = String(i + 1);
    const sup = ref.firstElementChild;
    if (sup?.tagName === 'SUP' && sup.textContent === label) return;
    const s = document.createElement('sup');
    s.textContent = label;
    ref.replaceChildren(s);
  });
}

/** A placeholder mark until the page numbers it (also used on the whiteboard). */
export function markFootnotes(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('.footnote-ref').forEach((ref) => {
    if (ref.childNodes.length) return;
    const s = document.createElement('sup');
    s.textContent = '*';
    ref.replaceChildren(s);
  });
}

/** The doc's footnotes in page order (from the stored HTML, so it works before anything renders). */
export function docFootnotes(doc: Doc): string[] {
  const out: string[] = [];
  const tpl = document.createElement('template');
  for (const n of pageNotes(doc))
    for (const b of n.blocks) {
      const sources = [b.text, ...(b.rows ?? []).flat()].filter((s) => s?.includes('footnote-ref'));
      for (const html of sources) {
        tpl.innerHTML = html;
        tpl.content.querySelectorAll('.footnote-ref').forEach((el) => out.push(el.getAttribute('data-note') ?? ''));
      }
    }
  return out;
}

/* ---------- editing ---------- */

const useFootnoteEdit = create<{ ref: HTMLElement | null; isNew: boolean }>(() => ({ ref: null, isNew: false }));

export function editFootnote(ref: HTMLElement, isNew = false) {
  useFootnoteEdit.setState({ ref, isNew });
}

/** Insert an empty footnote at the caret and open its editor. */
export function insertFootnote(host: HTMLElement) {
  host.focus();
  document.execCommand('insertHTML', false, '<span class="footnote-ref" data-note="" contenteditable="false"></span>​');
  const ref = Array.from(host.querySelectorAll<HTMLElement>('.footnote-ref')).find((s) => !s.getAttribute('data-note'));
  if (ref) editFootnote(ref, true);
}

const commit = (host: Element | null) => host?.dispatchEvent(new Event('input', { bubbles: true }));

export function FootnoteEditor() {
  const { ref, isNew } = useFootnoteEdit();
  const [value, setValue] = useState('');
  useEffect(() => setValue(ref?.getAttribute('data-note') ?? ''), [ref]);
  if (!ref || !ref.isConnected) return null;
  const host = ref.closest('.rich');
  const close = () => useFootnoteEdit.setState({ ref: null, isNew: false });
  const remove = () => {
    ref.remove();
    commit(host);
    close();
  };
  const save = () => {
    const v = value.trim();
    if (!v) return remove();
    ref.setAttribute('data-note', v);
    commit(host);
    close();
  };
  const cancel = () => (isNew && !ref.getAttribute('data-note') ? remove() : close());
  return (
    <Popover anchor={ref.getBoundingClientRect()} onClose={cancel} className="menu footnote-editor">
      <div className="menu-title">Footnote</div>
      <textarea
        className="input"
        autoFocus
        rows={3}
        value={value}
        placeholder="Source, comment or reference…"
        onMouseDown={(e) => e.stopPropagation()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancel();
          }
        }}
        aria-label="Footnote text"
      />
      <div className="math-actions">
        <button className="btn sm" onClick={remove}>
          <Trash2 size={13} /> Remove
        </button>
        <button className="btn btn-primary sm" onClick={save}>
          Save
        </button>
      </div>
    </Popover>
  );
}

/** The numbered list at the end of the page. Each number jumps back to its reference. */
export function FootnotesSection({ doc }: { doc: Doc }) {
  const notes = docFootnotes(doc);
  if (!notes.length) return null;
  return (
    <section className="footnotes" aria-label="Footnotes">
      <div className="footnotes-title">Footnotes</div>
      <ol>
        {notes.map((n, i) => (
          <li key={i}>
            <button
              className="footnote-back"
              title="Go to reference"
              onClick={(e) =>
                e.currentTarget.closest('.page-content')?.querySelectorAll('.footnote-ref')[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
            >
              {i + 1}.
            </button>
            <span>{n || <i className="muted">Empty footnote</i>}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
