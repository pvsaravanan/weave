import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { CalendarDays, FilePlus2, Files, Moon, Presentation, Search, Settings, Sparkles, Sun, Trash2 } from 'lucide-react';
import { useStore } from '@weave/store/store';
import { createFeatureTour } from '../onboarding/featureTour';
import { useWorkspaceDocs, docPlainText, journalPath } from './hooks';
import { usePointerHover } from './usePointerHover';
import { docIconComponent } from './DocIcon';

interface Result {
  key: string;
  group: string;
  label: string;
  sub?: string;
  icon: React.ComponentType<{ size?: number | string }>;
  run: () => void;
}

function highlight(text: string, q: string) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function QuickSearch({ onClose, onSettings }: { onClose: () => void; onSettings: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const hover = usePointerHover(setActive);
  const navigate = useNavigate();
  const docs = useWorkspaceDocs();
  const recent = useStore((s) => s.recent);
  const theme = useStore((s) => s.settings.theme);
  const listRef = useRef<HTMLDivElement>(null);

  const index = useMemo(() => docs.map((d) => ({ doc: d, text: docPlainText(d) })), [docs]);

  const results: Result[] = useMemo(() => {
    const query = q.trim().toLowerCase();
    const go = (id: string) => () => {
      navigate(`/doc/${id}`);
      onClose();
    };
    const out: Result[] = [];
    let matches: typeof index;
    if (!query) {
      const order = new Map(recent.map((id, i) => [id, i]));
      matches = [...index].sort(
        (a, b) => (order.get(a.doc.id) ?? 99) - (order.get(b.doc.id) ?? 99) || b.doc.updatedAt - a.doc.updatedAt,
      );
    } else {
      matches = index
        .map((x) => {
          const t = (x.doc.title || 'Untitled').toLowerCase();
          const score = t === query ? 0 : t.startsWith(query) ? 1 : t.includes(query) ? 2 : x.text.toLowerCase().includes(query) ? 3 : 9;
          return { ...x, score };
        })
        .filter((x) => x.score < 9)
        .sort((a, b) => a.score - b.score || b.doc.updatedAt - a.doc.updatedAt);
    }
    for (const m of matches.slice(0, 8)) {
      let sub: string | undefined;
      if (query) {
        const i = m.text.toLowerCase().indexOf(query);
        if (i >= 0) sub = (i > 30 ? '…' : '') + m.text.slice(Math.max(0, i - 30), i + 70).replace(/\n/g, ' ');
      }
      out.push({
        key: m.doc.id,
        group: query ? 'Docs' : 'Recent',
        label: m.doc.title || 'Untitled',
        sub,
        icon: docIconComponent(m.doc),
        run: go(m.doc.id),
      });
    }
    const create = (mode: 'page' | 'edgeless') => () => {
      const id = useStore.getState().createDoc({ title: q.trim(), mode });
      navigate(`/doc/${id}`);
      onClose();
    };
    const commands: Result[] = [
      { key: 'new-page', group: 'Create', label: q.trim() ? `New doc “${q.trim()}”` : 'New doc', icon: FilePlus2, run: create('page') },
      { key: 'new-edgeless', group: 'Create', label: q.trim() ? `New whiteboard “${q.trim()}”` : 'New whiteboard', icon: Presentation, run: create('edgeless') },
      {
        key: 'tour',
        group: 'Create',
        label: 'Create feature tour doc',
        icon: Sparkles,
        run: () => {
          const id = createFeatureTour();
          navigate(`/doc/${id}`);
          onClose();
        },
      },
      { key: 'all', group: 'Go to', label: 'All docs', icon: Files, run: () => (navigate('/all'), onClose()) },
      { key: 'journal', group: 'Go to', label: "Today's journal", icon: CalendarDays, run: () => (navigate(journalPath()), onClose()) },
      { key: 'trash', group: 'Go to', label: 'Trash', icon: Trash2, run: () => (navigate('/trash'), onClose()) },
      { key: 'settings', group: 'Go to', label: 'Settings', icon: Settings, run: () => (onClose(), onSettings()) },
      {
        key: 'theme',
        group: 'Commands',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => (useStore.getState().setSettings({ theme: theme === 'dark' ? 'light' : 'dark' }), onClose()),
      },
    ];
    const cmdMatches = query
      ? commands.filter((c) => (c.group === 'Create' && c.key !== 'tour') || `${c.label} ${c.key === 'tour' ? 'sample demo example' : ''}`.toLowerCase().includes(query))
      : commands;
    return [...out, ...cmdMatches];
  }, [q, index, recent, navigate, onClose, onSettings, theme]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  let lastGroup = '';
  return createPortal(
    <div className="modal-backdrop top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick-search">
        <div className="qs-input">
          <Search size={18} />
          <input
            autoFocus
            placeholder="Search docs or type a command…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                results[active]?.run();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
          />
        </div>
        <div className="qs-results" ref={listRef}>
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            const Icon = r.icon;
            return (
              <div key={r.key}>
                {header && <div className="menu-title">{header}</div>}
                <button className={`qs-item${i === active ? ' active' : ''}`} {...hover(i)} onClick={r.run}>
                  <Icon size={16} />
                  <div className="qs-text">
                    <div className="truncate">{highlight(r.label, q.trim())}</div>
                    {r.sub && <div className="qs-sub truncate">{highlight(r.sub, q.trim())}</div>}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
        <div className="qs-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
          <span>
            <kbd>esc</kbd> close
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
