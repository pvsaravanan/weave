import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  FolderPlus,
  ListTree,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Plus,
  Presentation,
  Printer,
  RotateCcw,
  Smile,
  Star,
  Tag as TagIcon,
  Trash2,
  Link2,
  MessageSquare,
  Check,
} from 'lucide-react';
import { useStore, docTitle, newBlock, newNote, setActiveDoc, consumeUndoNotice, historyBoundary } from '@weave/store/store';
import { AttachmentsSection, CommentsSection } from '../editor/RecordExtras';
import { pageNotes, elementOps } from '@weave/store/ops';
import type { Doc, DocIconData } from '@weave/model/types';
import { NoteEditor } from '../editor/NoteEditor';
import { Edgeless } from '../edgeless/Edgeless';
import { focusBlock, focusEditable } from '../editor/caret';
import { docToMd } from '@weave/core/markdown';
import { addDays, dayDistance, formatDay, friendlyTimestamp, isoDay, monthSpan, parseIsoDay } from '@weave/core/date';
import { htmlToText } from '@weave/core/html';
import { MenuButton, MenuDivider, MenuItem, Popover, Confirm, download, safeFilename, toast } from '../components/ui';
import { TagChip } from '../components/DocList';
import { docHasContent, docLinksTo, docPlainText, journalPath } from '../components/hooks';
import { escapeHtml } from '@weave/core/html';
import { SidebarToggle } from './PageHeader';
import { RowProperties, dbMutator } from '../editor/DatabaseBlock';
import type { Block as WBlock } from '@weave/model/types';
import { isModeSwitch, wantsDocUndo } from '../editor/keys';
import { DocIcon, IconGlyph, validIcon } from '../components/DocIcon';
import { FindBar, openFindBar, useFindBar } from './FindInPage';
import { FootnotesSection, numberFootnotes } from '../editor/Footnotes';
import { IconPicker } from '../components/IconPicker';
import { headingLevel } from '@weave/model/headings';

/** Block to put the caret in once a journal draft has turned into an entry. */
let pendingFocus: string | null = null;

const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && isoDay(parseIsoDay(day)) === day;

/**
 * Serves /doc/:docId and /journal/:day. A day with no entry shows a draft; typing in it creates
 * the entry, which this same component then renders in the same synchronous update — so the
 * editor takes over before the next keystroke arrives — and the address becomes /doc/:id
 * without remounting.
 */
export function DocPage() {
  const params = useParams();
  const day = params.day && validDay(params.day) ? params.day : undefined;
  const journalId = useStore((s) =>
    day ? Object.values(s.docs).find((d) => d.workspaceId === s.currentWorkspaceId && d.journal === day && !d.trashed)?.id : undefined,
  );
  const docId = params.docId ?? journalId;
  const doc = useStore((s) => (docId ? s.docs[docId] : undefined));
  const navigate = useNavigate();

  // a day's entry lives at /doc/:id
  useEffect(() => {
    if (params.day && journalId) navigate(`/doc/${journalId}`, { replace: true });
  }, [params.day, journalId]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (pendingFocus && doc) {
      focusBlock(pendingFocus, 'end');
      pendingFocus = null;
    }
  }, [doc?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!doc) return;
    const s = useStore.getState();
    if (s.currentWorkspaceId !== doc.workspaceId) s.setCurrentWorkspace(doc.workspaceId);
    s.visitDoc(doc.id);
    document.title = `${doc.title || 'Untitled'} · Weave`;
    return () => {
      document.title = 'Weave';
    };
  }, [doc?.id, doc?.title, doc?.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  // edits this page makes to other docs (row docs, mirrored relations) are undoable from here
  useEffect(() => {
    if (!docId) return;
    setActiveDoc(docId);
    return () => setActiveDoc(null);
  }, [docId]);

  // the find bar belongs to one doc
  useEffect(() => () => useFindBar.setState({ open: false }), [docId]);

  // undo / redo + mode switch
  useEffect(() => {
    if (!docId) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      // find in page (page mode; the whiteboard keeps the browser's own find)
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f' && useStore.getState().docs[docId]?.mode === 'page') {
        e.preventDefault();
        openFindBar();
        return;
      }
      // in a field that isn't part of the doc (comment draft, search, formula…), let the browser undo the typing
      if (mod && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') && !wantsDocUndo(e.target)) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const s = useStore.getState();
        if (e.shiftKey) s.redo(docId);
        else s.undo(docId);
        const notice = consumeUndoNotice();
        if (notice) toast(notice);
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useStore.getState().redo(docId);
        const notice = consumeUndoNotice();
        if (notice) toast(notice);
      } else if (isModeSwitch(e)) {
        e.preventDefault();
        window.getSelection()?.removeAllRanges();
        useStore.getState().updateDoc(docId, (d) => void (d.mode = d.mode === 'page' ? 'edgeless' : 'page'), { history: false, touch: false });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docId]);

  if (params.day && !day) return <Navigate to="/all" replace />;
  if (day && !doc) return <JournalDraft day={day} />;
  if (!doc) {
    return (
      <div className="empty-state full">
        <p>This doc doesn't exist or was deleted.</p>
        <button className="btn" onClick={() => navigate('/all')}>
          Back to all docs
        </button>
      </div>
    );
  }

  return (
    <div className="doc-page">
      <DocHeader doc={doc} />
      {doc.trashed && <TrashBanner doc={doc} />}
      {doc.mode === 'page' ? <PageView doc={doc} /> : <Edgeless key={doc.id} docId={doc.id} />}
    </div>
  );
}

function TrashBanner({ doc }: { doc: Doc }) {
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const s = useStore.getState();
  return (
    <div className="trash-banner">
      <Trash2 size={15} /> This doc is in the trash.
      <button className="btn sm" onClick={() => s.restoreDoc(doc.id)}>
        <RotateCcw size={14} /> Restore
      </button>
      <button className="btn sm btn-danger" onClick={() => setConfirm(true)}>
        Delete permanently
      </button>
      {confirm && (
        <Confirm
          title="Delete permanently?"
          message="This doc will be deleted forever."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            s.deleteDoc(doc.id);
            navigate('/trash');
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}

/* ---------- header ---------- */

function DocHeader({ doc }: { doc: Doc }) {
  const navigate = useNavigate();
  const s = useStore.getState();
  const fullWidthDefault = useStore((st) => st.settings.fullWidth);
  const collections = useStore((st) => st.collections);
  const outlineOpen = useOutline((o) => o.open);
  const mine = Object.values(collections).filter((c) => c.workspaceId === doc.workspaceId);
  const full = doc.fullWidth ?? fullWidthDefault;
  const setMode = (mode: Doc['mode']) => {
    window.getSelection()?.removeAllRanges();
    s.updateDoc(doc.id, (d) => void (d.mode = mode), { history: false, touch: false });
  };
  const titleOf = (id: string) => docTitle(id);

  return (
    <header className="page-header doc-header">
      <SidebarToggle />
      <div className="breadcrumb truncate">
        {validIcon(doc.icon) ? <DocIcon doc={doc} size={15} /> : doc.journal && <CalendarDays size={15} />}
        <span className="truncate">{doc.title || 'Untitled'}</span>
      </div>
      <div className="mode-switch" role="tablist" title="Switch mode (⌥S)">
        <button className={doc.mode === 'page' ? 'active' : ''} onClick={() => setMode('page')} role="tab">
          <FileText size={15} /> Page
        </button>
        <button className={doc.mode === 'edgeless' ? 'active' : ''} onClick={() => setMode('edgeless')} role="tab">
          <Presentation size={15} /> Edgeless
        </button>
      </div>
      <div className="spacer" />
      <div className="header-actions">
        {doc.mode === 'page' && (
          <button className={`icon-btn${outlineOpen ? ' active' : ''}`} title="Outline" onClick={() => useOutline.setState({ open: !outlineOpen })}>
            <ListTree size={17} />
          </button>
        )}
        {doc.mode === 'page' && (
          <button
            className="icon-btn comments-btn"
            title="Comments"
            aria-label={`Comments (${doc.comments?.length ?? 0})`}
            onClick={() => {
              const el = document.getElementById('doc-comments');
              el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              setTimeout(() => el?.querySelector<HTMLTextAreaElement>('textarea')?.focus(), 350);
            }}
          >
            <MessageSquare size={17} />
            {!!doc.comments?.length && <span className="badge-count">{doc.comments.length}</span>}
          </button>
        )}
        <button
          className={`icon-btn${doc.favorite ? ' fav' : ''}`}
          title={doc.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => s.updateDoc(doc.id, (d) => void (d.favorite = !d.favorite), { history: false, touch: false })}
        >
          <Star size={17} fill={doc.favorite ? 'currentColor' : 'none'} />
        </button>
        <MenuButton align="end" button={<MoreHorizontal size={17} />} title="More">
          {(close) => (
            <div className="menu" style={{ minWidth: 230 }}>
              {doc.mode === 'page' && (
                <MenuItem
                  icon={full ? Minimize2 : Maximize2}
                  label={full ? 'Standard width' : 'Full width'}
                  onClick={() => (s.updateDoc(doc.id, (d) => void (d.fullWidth = !full), { history: false, touch: false }), close())}
                />
              )}
              <MenuItem
                icon={Link2}
                label="Copy link"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.href);
                  toast('Link copied');
                  close();
                }}
              />
              <MenuItem
                icon={Copy}
                label="Duplicate"
                onClick={() => {
                  const id = s.duplicateDoc(doc.id);
                  close();
                  if (id) navigate(`/doc/${id}`);
                }}
              />
              {mine.length > 0 && (
                <>
                  <MenuDivider />
                  <div className="menu-title">Add to collection</div>
                  {mine.map((c) => (
                    <MenuItem key={c.id} icon={FolderPlus} label={c.name} checked={c.docIds.includes(doc.id)} onClick={() => s.toggleInCollection(c.id, doc.id)} />
                  ))}
                </>
              )}
              <MenuDivider />
              <div className="menu-title">Export</div>
              <MenuItem
                icon={Download}
                label="Markdown (.md)"
                onClick={() => (download(`${safeFilename(doc.title)}.md`, docToMd(doc, titleOf), 'text/markdown'), close())}
              />
              <MenuItem
                icon={Download}
                label="Weave doc (.json)"
                onClick={() => (download(`${safeFilename(doc.title)}.weave-doc.json`, JSON.stringify(doc, null, 2), 'application/json'), close())}
              />
              <MenuItem
                icon={Printer}
                label="Print / PDF"
                onClick={() => {
                  close();
                  if (doc.mode !== 'page') setMode('page');
                  setTimeout(() => window.print(), 100);
                }}
              />
              <MenuDivider />
              <MenuItem
                icon={Trash2}
                danger
                label="Move to trash"
                onClick={() => {
                  s.trashDoc(doc.id);
                  close();
                  navigate('/all');
                  toast(`Moved “${doc.title || 'Untitled'}” to trash`, { label: 'Undo', run: () => s.restoreDoc(doc.id) });
                }}
              />
            </div>
          )}
        </MenuButton>
      </div>
    </header>
  );
}

/* ---------- outline state ---------- */

const useOutline = create<{ open: boolean }>(() => ({ open: false }));

/* ---------- page view ---------- */

function PageView({ doc }: { doc: Doc }) {
  const fullWidthDefault = useStore((s) => s.settings.fullWidth);
  const outlineOpen = useOutline((o) => o.open);
  const notes = pageNotes(doc);
  const full = doc.fullWidth ?? fullWidthDefault;
  const readOnly = doc.trashed;
  const scrollRef = useRef<HTMLDivElement>(null);
  // footnote numbers follow reading order across the whole page (after every block has rendered)
  useEffect(() => numberFootnotes(scrollRef.current?.querySelector('.page-content') ?? null));

  return (
    <div className="page-wrap">
      {doc.journal && <JournalCalendar day={doc.journal} />}
      <FindBar docId={doc.id} scope={scrollRef} />
      <div className="page-scroll" data-editor-scope="" ref={scrollRef}>
        <div className={`page-content${full ? ' full' : ''}`}>
          {doc.journal && <JournalStrip day={doc.journal} />}
          {doc.journal && <JournalEyebrow day={doc.journal} />}
          <TitleEditor doc={doc} readOnly={readOnly} />
          <Properties doc={doc} readOnly={readOnly} />
          <RowSource doc={doc} readOnly={readOnly} />
          {notes.length === 0 && (
            <div className="empty-note">
              All notes are canvas-only.{' '}
              <button
                className="link"
                onClick={() => useStore.getState().updateDoc(doc.id, (d) => void d.elements.push(newNote()))}
              >
                Add a page section
              </button>
            </div>
          )}
          {notes.map((n, i) => (
            <div key={n.id} className="page-note">
              {i > 0 && <div className="note-sep" title="Separate note on the canvas" />}
              {notes.length > 1 && !readOnly && (
                // reorder sections here or from the whiteboard toolbar; canvas z-order is separate
                <div className="section-tools" contentEditable={false}>
                  <button className="icon-btn sm" title="Move section up" aria-label="Move section up" disabled={i === 0} onClick={() => elementOps(doc.id).movePageSection(n.id, -1)}>
                    <ChevronUp size={14} />
                  </button>
                  <button className="icon-btn sm" title="Move section down" aria-label="Move section down" disabled={i === notes.length - 1} onClick={() => elementOps(doc.id).movePageSection(n.id, 1)}>
                    <ChevronDown size={14} />
                  </button>
                </div>
              )}
              <NoteEditor docId={doc.id} noteId={n.id} readOnly={readOnly} />
            </div>
          ))}
          <FootnotesSection doc={doc} />
          <DocExtras doc={doc} readOnly={readOnly} />
          <Backlinks doc={doc} />
        </div>
      </div>
      {outlineOpen && <Outline doc={doc} />}
    </div>
  );
}

function TitleEditor({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = ref.current!;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [doc.title]);
  // focus the title of brand-new, empty docs
  useEffect(() => {
    if (!doc.title && Date.now() - doc.createdAt < 2000 && !doc.journal) ref.current?.focus();
  }, [doc.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = () => {
    const n = pageNotes(useStore.getState().docs[doc.id]);
    return n[0]?.blocks[0];
  };
  return (
    <>
      <DocIconControl doc={doc} readOnly={readOnly} />
      <textarea
      ref={ref}
      className="doc-title"
      rows={1}
      placeholder="Title"
      value={doc.title}
      readOnly={readOnly}
      data-editable=""
      onChange={(e) => useStore.getState().updateDoc(doc.id, (d) => void (d.title = e.target.value.replace(/\n/g, '')))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
          e.preventDefault();
          const b = first();
          if (b) focusBlock(b.id, 'start');
        }
      }}
    />
    </>
  );
}

/** The doc's icon above the title (click to change or remove), or a hover button to add one. */
function DocIconControl({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const setIcon = (icon: DocIconData | undefined) => useStore.getState().updateDoc(doc.id, (d) => void (d.icon = icon));
  const icon = validIcon(doc.icon);
  if (readOnly && !icon) return null;
  return (
    <div className="doc-icon-row">
      {icon ? (
        <button
          className="doc-icon-big"
          title={readOnly ? undefined : 'Change icon'}
          aria-label="Change icon"
          disabled={readOnly}
          onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        >
          <IconGlyph icon={icon} size={icon.type === 'emoji' ? 56 : 48} />
        </button>
      ) : (
        <button className="doc-icon-add" onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
          <Smile size={15} /> Add icon
        </button>
      )}
      {anchor && <IconPicker anchor={anchor} current={icon} onPick={setIcon} onRemove={() => setIcon(undefined)} onClose={() => setAnchor(null)} />}
    </div>
  );
}

function Properties({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [q, setQ] = useState('');
  const tags = useStore((s) => s.tags);
  const s = useStore.getState();
  const available = Object.values(tags).filter((t) => t.workspaceId === doc.workspaceId);
  const matches = available.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = available.some((t) => t.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) =>
    s.updateDoc(doc.id, (d) => void (d.tags = d.tags.includes(id) ? d.tags.filter((t) => t !== id) : [...d.tags, id]));

  return (
    <div className="properties">
      <div className="prop">
        <span className="prop-name">
          <TagIcon size={14} /> Tags
        </span>
        <div className="prop-value tags">
          {doc.tags.map((t) => (
            <Link to={`/tag/${t}`} key={t}>
              <TagChip id={t} onRemove={readOnly ? undefined : () => toggle(t)} />
            </Link>
          ))}
          {!readOnly && (
            <button className="chip ghost" onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
              <Plus size={12} /> Add tag
            </button>
          )}
        </div>
      </div>
      <div className="prop">
        <span className="prop-name">
          <Clock size={14} /> Edited
        </span>
        <span className="prop-value muted" title={new Date(doc.updatedAt).toLocaleString()}>
          {friendlyTimestamp(doc.updatedAt)}
        </span>
      </div>
      {/* created only adds information when it differs from the last edit */}
      {doc.updatedAt - doc.createdAt >= 60_000 && (
        <div className="prop">
          <span className="prop-name">
            <CalendarDays size={14} /> Created
          </span>
          <span className="prop-value muted" title={new Date(doc.createdAt).toLocaleString()}>
            {friendlyTimestamp(doc.createdAt)}
          </span>
        </div>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={() => (setAnchor(null), setQ(''))} className="menu picker">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = q.trim();
              if (!name) return;
              const hit = available.find((t) => t.name.toLowerCase() === name.toLowerCase());
              const id = hit?.id ?? s.createTag(doc.workspaceId, name);
              if (!doc.tags.includes(id)) toggle(id);
              setQ('');
            }}
          >
            <input className="input sm" autoFocus placeholder="Search or create a tag" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="picker-list">
            {matches.map((t) => (
              <MenuItem key={t.id} label={<TagChip id={t.id} />} checked={doc.tags.includes(t.id)} onClick={() => toggle(t.id)} />
            ))}
            {q.trim() && !exact && (
              <MenuItem
                icon={Plus}
                label={`Create “${q.trim()}”`}
                onClick={() => {
                  toggle(s.createTag(doc.workspaceId, q.trim()));
                  setQ('');
                }}
              />
            )}
            {!matches.length && !q.trim() && <div className="nav-empty">Type to create your first tag</div>}
          </div>
        </Popover>
      )}
    </div>
  );
}

function Backlinks({ doc }: { doc: Doc }) {
  const docs = useStore((s) => s.docs);
  const links = useMemo(
    () => Object.values(docs).filter((d) => d.id !== doc.id && d.workspaceId === doc.workspaceId && !d.trashed && docLinksTo(d, doc.id)),
    [docs, doc.id, doc.workspaceId],
  );
  if (!links.length) return null;
  return (
    <div className="backlinks">
      <div className="backlinks-title">
        <Link2 size={14} /> {links.length} backlink{links.length > 1 ? 's' : ''}
      </div>
      {links.map((d) => (
        <Link key={d.id} to={`/doc/${d.id}`} className="backlink">
          <DocIcon doc={d} size={15} />
          {d.title || 'Untitled'}
        </Link>
      ))}
    </div>
  );
}

function Outline({ doc }: { doc: Doc }) {
  const headings = pageNotes(doc).flatMap((n) =>
    n.blocks.filter((b) => headingLevel(b.type) > 0).map((b) => ({ ...b, noteId: n.id })),
  );
  return (
    <aside className="outline">
      <div className="outline-title">Outline</div>
      <button className="outline-item lvl-0" onClick={() => document.querySelector('.doc-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
        {doc.title || 'Untitled'}
      </button>
      {headings.map((h) => (
        <button
          key={h.id}
          className={`outline-item lvl-${h.type.slice(1)}`}
          onClick={() => {
            const el = document.querySelector<HTMLElement>(`[data-block-id="${h.id}"] [data-editable]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (el) setTimeout(() => focusEditable(el, 'end'), 300);
          }}
        >
          {htmlToText(h.text) || 'Untitled heading'}
        </button>
      ))}
      {!headings.length && <div className="nav-empty">Headings will appear here</div>}
    </aside>
  );
}

function JournalStrip({ day }: { day: string }) {
  const navigate = useNavigate();
  const docs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  // only days with something written count as entries (an untouched entry shows no dot)
  const days = new Set(Object.values(docs).filter((d) => d.workspaceId === wid && d.journal && !d.trashed && docHasContent(d)).map((d) => d.journal!));
  const go = (d: string) => navigate(journalPath(d));
  const today = isoDay();
  const start = parseIsoDay(day);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // monday
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return isoDay(d);
  });
  return (
    <nav className="journal-strip" aria-label="Journal week">
      <div className="js-head">
        <span className="js-month">{monthSpan(week[0], week[6])}</span>
        <div className="js-controls">
          <button className="icon-btn sm" title="Previous week" aria-label="Previous week" onClick={() => go(addDays(day, -7))}>
            <ChevronLeft size={16} />
          </button>
          <button className="js-today" disabled={day === today} onClick={() => go(today)} title={formatDay(today)}>
            Today
          </button>
          <button className="icon-btn sm" title="Next week" aria-label="Next week" onClick={() => go(addDays(day, 7))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="js-days">
        {week.map((d) => {
          const date = parseIsoDay(d);
          const weekend = date.getDay() === 0 || date.getDay() === 6;
          return (
            <button
              key={d}
              className={`journal-day${d === day ? ' active' : ''}${d === today ? ' today' : ''}${weekend ? ' weekend' : ''}`}
              onClick={() => go(d)}
              aria-current={d === day ? 'date' : undefined}
              title={`${formatDay(d)}${days.has(d) ? ' · has an entry' : ''}`}
            >
              <span className="jd-name">{date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className="jd-num">{date.getDate()}</span>
              <span className={`jd-dot${days.has(d) ? ' on' : ''}`} />
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * A day with no journal entry yet: same layout as an entry, but nothing is created until the
 * first keystroke. Then the entry is created with what was typed and DocPage renders it.
 */
function JournalDraft({ day }: { day: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.title = `${formatDay(day)} · Weave`;
    if (box.current) box.current.textContent = '';
    return () => void (document.title = 'Weave');
  }, [day]);

  const onInput = (e?: React.FormEvent<HTMLDivElement>) => {
    // mid-composition (Chinese, Japanese, Korean input): wait for compositionend, or the entry would
    // be created from half a word and the editor would take over while the IME is still open
    if (e && (e.nativeEvent as InputEvent).isComposing) return;
    const text = box.current?.innerText.replace(/\n+$/, '') ?? '';
    if (!text.trim()) return;
    const block = newBlock('paragraph', escapeHtml(text));
    pendingFocus = block.id;
    useStore.getState().createDoc({ journal: day, blocks: [block] });
  };

  return (
    <div className="doc-page">
      <header className="page-header doc-header">
        <SidebarToggle />
        <div className="breadcrumb truncate">
          <CalendarDays size={15} />
          <span className="truncate">{formatDay(day)}</span>
        </div>
      </header>
      <div className="page-wrap">
        <JournalCalendar day={day} />
        <div className="page-scroll">
          <div className="page-content">
            <JournalStrip day={day} />
            <JournalEyebrow day={day} />
            <div className="doc-title journal-draft-title">{formatDay(day)}</div>
            <div
              ref={box}
              className="journal-draft"
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-label={`Start writing for ${formatDay(day)}`}
              data-placeholder="Start writing…"
              onInput={onInput}
              onCompositionEnd={() => onInput()}
              onKeyDown={(e) => {
                // a single line until the editor takes over; Enter there makes new blocks
                // (Enter that confirms an IME conversion is left to the IME)
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault();
              }}
              onPaste={(e) => {
                e.preventDefault();
                document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' '));
              }}
            />
            <p className="journal-draft-hint">Nothing is saved for this day until you start typing.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Month calendar beside a journal entry (wide windows; narrow ones use the week strip). */
function JournalCalendar({ day }: { day: string }) {
  const navigate = useNavigate();
  const docs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  const entries = useMemo(
    () => Object.values(docs).filter((d) => d.workspaceId === wid && d.journal && !d.trashed && docHasContent(d)),
    [docs, wid],
  );
  const days = new Set(entries.map((d) => d.journal!));
  const today = isoDay();
  // the month being browsed follows the open entry, but can be paged independently
  const [month, setMonth] = useState(() => day.slice(0, 7));
  useEffect(() => setMonth(day.slice(0, 7)), [day]);
  const go = (d: string) => navigate(journalPath(d));

  const first = parseIsoDay(`${month}-01`);
  const gridStart = new Date(first);
  gridStart.setDate(1 - ((first.getDay() + 6) % 7)); // monday on or before the 1st
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
  const weeks = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + r * 7 + c);
      return isoDay(d);
    }),
  );
  const shift = (n: number) => {
    const d = new Date(first);
    d.setMonth(d.getMonth() + n);
    setMonth(isoDay(d).slice(0, 7));
  };
  const weekdayInitials = weeks[0].map((d) => parseIsoDay(d).toLocaleDateString(undefined, { weekday: 'narrow' }));
  const monthName = first.toLocaleDateString(undefined, { month: 'long' });
  const inMonth = entries
    .filter((d) => d.journal!.startsWith(month))
    .sort((a, b) => (a.journal! < b.journal! ? 1 : -1));

  return (
    <aside className="journal-calendar" aria-label="Journal calendar">
      <div className="jc-card">
        <div className="jc-head">
          <button className="icon-btn sm" aria-label="Previous month" title="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft size={16} />
          </button>
          <span className="jc-month">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
          <button className="icon-btn sm" aria-label="Next month" title="Next month" onClick={() => shift(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="jc-grid" role="grid">
          {weekdayInitials.map((w, i) => (
            <span key={i} className={`jc-wd${i < 5 ? ' weekday' : ''}`} aria-hidden>
              {w}
            </span>
          ))}
          {weeks.map((week) => (
            <div key={week[0]} className={`jc-week${week.includes(day) ? ' current' : ''}`} role="row">
              {week.map((d) => {
                const date = parseIsoDay(d);
                const out = !d.startsWith(month);
                return (
                  <button
                    key={d}
                    role="gridcell"
                    className={`jc-day${d === day ? ' active' : ''}${d === today ? ' today' : ''}${out ? ' out' : ''}`}
                    aria-current={d === day ? 'date' : undefined}
                    aria-label={`${formatDay(d)}${days.has(d) ? ', has an entry' : ''}`}
                    onClick={() => go(d)}
                  >
                    {date.getDate()}
                    {days.has(d) && <span className="jc-dot" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {(day !== today || month !== today.slice(0, 7)) && (
          <button className="jc-today" onClick={() => (month !== today.slice(0, 7) && day === today ? setMonth(today.slice(0, 7)) : go(today))}>
            Go to today
          </button>
        )}
      </div>

      <div className="jc-section">
        <div className="jc-section-title">Entries in {monthName}</div>
        {inMonth.length === 0 && <div className="jc-empty">No entries yet. Pick a day to start one.</div>}
        {inMonth.slice(0, 12).map((d, i) => {
          const preview = docPlainText(d).trim().split('\n')[0];
          const active = d.journal === day;
          return (
            <button key={d.id} className={`jc-entry${active ? ' active' : ''}`} onClick={() => go(d.journal!)}>
              <span className="jc-ring" style={{ ['--ring' as string]: ENTRY_COLORS[i % ENTRY_COLORS.length] }}>
                {active && <Check size={11} strokeWidth={3} />}
              </span>
              <span className="jc-entry-text">
                <span className="jc-entry-date">{parseIsoDay(d.journal!).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                {preview && <span className="jc-entry-preview truncate">{preview}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

const ENTRY_COLORS = ['#e8590c', '#30a46c', '#e5b80b', '#3e63dd', '#8e4ec6', '#d6409f'];

/** "Sunday · Today" above a journal's title. */
function JournalEyebrow({ day }: { day: string }) {
  const rel = dayDistance(day);
  return (
    <div className="journal-eyebrow">
      {parseIsoDay(day).toLocaleDateString(undefined, { weekday: 'long' })}
      <span className={`je-rel${rel === 'Today' ? ' today' : ''}`}>{rel}</span>
    </div>
  );
}

/* ---------- row docs: show the database row this doc belongs to ---------- */

/** "docId|noteId|blockId|rowId" of the database row whose own doc is `docId`, or ''. */
function findRowLocation(docs: Record<string, Doc>, docId: string, workspaceId: string): string {
  for (const d of Object.values(docs)) {
    if (d.workspaceId !== workspaceId || d.trashed) continue;
    for (const e of d.elements) {
      if (e.type !== 'note') continue;
      for (const b of e.blocks) {
        const r = b.db?.rows.find((x) => x.docId === docId);
        if (r) return `${d.id}|${e.id}|${b.id}|${r.id}`;
      }
    }
  }
  return '';
}

function RowSource({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const loc = useStore((s) => findRowLocation(s.docs, doc.id, doc.workspaceId));
  const [hostId, noteId, blockId, rowId] = loc ? loc.split('|') : [];
  const block = useStore((s) => {
    if (!loc) return undefined;
    const n = s.docs[hostId]?.elements.find((e) => e.id === noteId);
    return n?.type === 'note' ? (n.blocks.find((b) => b.id === blockId) as WBlock | undefined) : undefined;
  });
  const hostTitle = useStore((s) => (loc ? s.docs[hostId]?.title : ''));
  const db = block?.db;
  const row = db?.rows.find((r) => r.id === rowId);
  if (!db || !row) return null;
  return (
    <div className="row-source">
      <div className="row-source-head">
        <ListTree size={14} /> Row in <b>{db.title || 'Untitled database'}</b> ·{' '}
        <Link to={`/doc/${hostId}`} className="link">
          {hostTitle || 'Untitled'}
        </Link>
      </div>
      <RowProperties db={db} row={row} mutate={dbMutator(hostId, noteId, blockId)} readOnly={readOnly} />
    </div>
  );
}

/* ---------- attachments & comments on the doc itself ---------- */

function DocExtras({ doc, readOnly }: { doc: Doc; readOnly?: boolean }) {
  const change = (fn: (d: Doc) => void) => {
    // each attachment / comment action is its own undo step
    historyBoundary(doc.id);
    useStore.getState().updateDoc(doc.id, fn);
    historyBoundary(doc.id);
  };
  return (
    <div className="doc-extras">
      <AttachmentsSection
        items={doc.attachments}
        readOnly={readOnly}
        onAdd={(added) => change((d) => void (d.attachments = [...(d.attachments ?? []), ...added]))}
        onRemove={(id) => change((d) => void (d.attachments = (d.attachments ?? []).filter((a) => a.id !== id)))}
      />
      <CommentsSection
        anchorId="doc-comments"
        comments={doc.comments}
        readOnly={readOnly}
        onPost={(c) => change((d) => void (d.comments = [...(d.comments ?? []), c]))}
        onEdit={(id, text) =>
          change((d) => {
            const c = d.comments?.find((x) => x.id === id);
            if (c) Object.assign(c, { text, editedAt: Date.now() });
          })
        }
        onDelete={(id) => change((d) => void (d.comments = (d.comments ?? []).filter((c) => c.id !== id)))}
      />
    </div>
  );
}
