import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { ArrowLeftRight, Maximize2, X } from 'lucide-react';
import type { Doc } from '@weave/model/types';
import { useStore } from '@weave/store/store';
import { setActiveDoc } from '@weave/store/store';
import { DocIcon } from '../components/DocIcon';
import { MenuItem, Popover } from '../components/ui';
import { usePointerHover } from '../components/usePointerHover';

/**
 * Two docs side by side: the address's doc on the left and `?beside=<id>` on the right. Blocks
 * can be dragged between them (a copy, with new ids, lands in the other doc). Undo, redo and the
 * mode switch act on whichever side was used last.
 */

export const BESIDE_PARAM = 'beside';
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;

/** The doc whose side was last clicked or typed in (null: the main one). */
export const useActivePane = create<{ docId: string | null }>(() => ({ docId: null }));

export function activatePane(docId: string) {
  if (useActivePane.getState().docId !== docId) useActivePane.setState({ docId });
  setActiveDoc(docId);
}

export const besidePath = (main: string, beside: string) => `/doc/${main}?${BESIDE_PARAM}=${encodeURIComponent(beside)}`;

/**
 * Opening docs from links: ⌥-click (Alt-click) opens the doc beside the one being viewed;
 * a plain click opens it as usual. Returns a click handler for links to `id`.
 */
export function useOpenDoc() {
  const navigate = useNavigate();
  const location = useLocation();
  const current = matchPath('/doc/:docId', location.pathname)?.params.docId;
  return (id: string, e?: { altKey?: boolean; preventDefault?: () => void }) => {
    if (e?.altKey && current && current !== id) {
      e.preventDefault?.();
      navigate(besidePath(current, id));
      return true;
    }
    return false;
  };
}

/** The right-hand side: a compact header and the doc itself. */
export function SidePane({ doc, mainId, children }: { doc: Doc; mainId: string; children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <section
      className="doc-pane"
      aria-label={`Beside: ${doc.title || 'Untitled'}`}
      onPointerDownCapture={() => activatePane(doc.id)}
      onFocusCapture={() => activatePane(doc.id)}
    >
      <header className="pane-header">
        <DocIcon doc={doc} size={15} />
        <span className="pane-title truncate">{doc.title || 'Untitled'}</span>
        <div className="spacer" />
        <button className="icon-btn sm" title="Swap sides" aria-label="Swap sides" onClick={() => navigate(besidePath(doc.id, mainId))}>
          <ArrowLeftRight size={15} />
        </button>
        <button className="icon-btn sm" title="Open on its own" aria-label="Open on its own" onClick={() => navigate(`/doc/${doc.id}`)}>
          <Maximize2 size={15} />
        </button>
        <button className="icon-btn sm" title="Close" aria-label="Close side view" onClick={() => navigate(`/doc/${mainId}`)}>
          <X size={15} />
        </button>
      </header>
      {children}
    </section>
  );
}

/** Drag to resize the two sides; double-click to make them equal. */
export function SplitDivider({ onRatio }: { onRatio: (r: number | undefined) => void }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={`split-divider${dragging ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the two docs"
      title="Drag to resize · double-click to make equal"
      onDoubleClick={() => onRatio(undefined)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
        setDragging(true);
        const move = (ev: PointerEvent) => onRatio(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, (ev.clientX - box.left) / box.width)));
        const up = () => {
          setDragging(false);
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      }}
    />
  );
}

/** Pick a doc to open beside `mainId` (from the doc's ⋯ menu). */
export function BesidePicker({ mainId, anchor, onClose }: { mainId: string; anchor: DOMRect; onClose: () => void }) {
  const navigate = useNavigate();
  const docs = useStore((s) => s.docs);
  const workspaceId = useStore((s) => s.docs[mainId]?.workspaceId);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const hover = usePointerHover(setActive);
  const list = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return Object.values(docs)
      .filter((d) => d.workspaceId === workspaceId && !d.trashed && d.id !== mainId && (!s || (d.title || 'untitled').toLowerCase().includes(s)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 30);
  }, [docs, workspaceId, mainId, q]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => list.current?.querySelector('.menu-item.active')?.scrollIntoView?.({ block: 'nearest' }), [active]);
  const pick = (id: string) => {
    onClose();
    navigate(besidePath(mainId, id));
  };
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu picker">
      <input
        className="input sm"
        autoFocus
        placeholder="Open a doc beside this one"
        aria-label="Open a doc beside this one"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (items.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
          } else if (e.key === 'Enter' && items[active]) {
            e.preventDefault();
            pick(items[active].id);
          }
        }}
      />
      <div className="picker-list" ref={list}>
        {items.map((d, i) => (
          <div key={d.id} {...hover(i)}>
            <MenuItem
              label={
                <span className="beside-item">
                  <DocIcon doc={d} size={15} /> <span className="truncate">{d.title || 'Untitled'}</span>
                </span>
              }
              active={i === active}
              onClick={() => pick(d.id)}
            />
          </div>
        ))}
        {!items.length && <div className="nav-empty">No other docs{q.trim() ? ' match' : ''}</div>}
      </div>
    </Popover>
  );
}
