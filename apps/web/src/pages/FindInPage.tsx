import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useStore } from '@weave/store/store';

/**
 * Find in page (⌘F / Ctrl+F). Matches are highlighted with the CSS Custom Highlight API, which
 * styles text ranges without touching the DOM — wrapping matches in elements would disturb the
 * contentEditable editor and could be saved into the doc. Browsers without the API still get the
 * count and jump to each match (by selecting it).
 */

export const useFindBar = create<{ open: boolean; focusSeq: number }>(() => ({ open: false, focusSeq: 0 }));
/** Open the find bar, or focus it again if it is already open. */
export const openFindBar = () => useFindBar.setState((s) => ({ open: true, focusSeq: s.focusSeq + 1 }));

/** Text that isn't doc content: the find bar itself, toolbars, menus, buttons. */
const SKIP = '.find-bar, button, select, input, textarea, [aria-hidden="true"], .block-gutter, .section-tools';

/** Case-insensitive matches of `query` in the visible text under `root`, in document order. */
export function findMatches(root: Node, query: string): Range[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const out: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + q.length);
      out.push(r);
    }
  }
  return out;
}

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = (): HighlightRegistry | null => (globalThis.CSS as unknown as { highlights?: HighlightRegistry })?.highlights ?? null;
const HighlightCtor = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

function paint(all: Range[], current: Range | undefined) {
  const reg = registry();
  if (!reg || !HighlightCtor) return false;
  reg.set('weave-find', new HighlightCtor(...all));
  if (current) reg.set('weave-find-current', new HighlightCtor(current));
  else reg.delete('weave-find-current');
  return true;
}
function clearPaint() {
  const reg = registry();
  reg?.delete('weave-find');
  reg?.delete('weave-find-current');
}

export function FindBar({ docId, scope }: { docId: string; scope: React.RefObject<HTMLElement> }) {
  const { open, focusSeq } = useFindBar();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [matches, setMatches] = useState<Range[]>([]);
  const input = useRef<HTMLInputElement>(null);
  // re-search when the doc changes (typing, undo), so ranges never point at replaced text
  const docVersion = useStore((s) => s.docs[docId]);

  useLayoutEffect(() => {
    if (!open) return;
    input.current?.focus();
    input.current?.select();
  }, [open, focusSeq]);

  useEffect(() => {
    if (!open || !scope.current) return;
    // after React has committed the edit to the DOM
    const t = requestAnimationFrame(() => setMatches(scope.current ? findMatches(scope.current, query) : []));
    return () => cancelAnimationFrame(t);
  }, [open, query, docVersion, scope]);

  const current = matches.length ? Math.min(index, matches.length - 1) : -1;

  useEffect(() => {
    if (!open) return clearPaint();
    const r = current >= 0 ? matches[current] : undefined;
    const painted = paint(matches, r);
    if (r) {
      const el = r.startContainer.parentElement;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (!painted) {
        // no Highlight API: show the current match as the selection instead
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      }
    }
  }, [open, matches, current]);

  useEffect(() => () => clearPaint(), []);

  if (!open) return null;
  const close = () => {
    useFindBar.setState({ open: false });
    clearPaint();
  };
  const step = (d: 1 | -1) => matches.length && setIndex((i) => (Math.min(i, matches.length - 1) + d + matches.length) % matches.length);

  return (
    <div className="find-bar" role="search">
      <input
        ref={input}
        className="input sm"
        placeholder="Find in page"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
        aria-label="Find in page"
      />
      <span className="find-count" aria-live="polite">
        {query ? (matches.length ? `${current + 1}/${matches.length}` : 'No results') : ''}
      </span>
      <button className="icon-btn sm" title="Previous (⇧↵)" aria-label="Previous match" disabled={!matches.length} onClick={() => step(-1)}>
        <ChevronUp size={15} />
      </button>
      <button className="icon-btn sm" title="Next (↵)" aria-label="Next match" disabled={!matches.length} onClick={() => step(1)}>
        <ChevronDown size={15} />
      </button>
      <button className="icon-btn sm" title="Close (Esc)" aria-label="Close find" onClick={close}>
        <X size={15} />
      </button>
    </div>
  );
}
