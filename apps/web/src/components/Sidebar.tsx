import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import {
  CalendarDays,
  ChevronDown,
  FilePlus2,
  Files,
  Folder,
  Import,
  Plus,
  Presentation,
  Search,
  Settings as SettingsIcon,
  Tag as TagIcon,
  Trash2,
  Pencil,
  Clock,
  ChevronsLeft,
  PlusCircle,
  HelpCircle,
  LayoutTemplate,
} from 'lucide-react';
import { DocIcon } from './DocIcon';
import { useOpenDoc } from '../pages/SplitView';
import { canCopyToDoc, copyDraggedToDoc, hideDropLine } from '../editor/blockDrag';
import { WEAVE_MARK_PATH, WEAVE_WORDMARK_PATH, WEAVE_WORDMARK_WIDTH } from './logoPath';
import { useStore, newBlock } from '@weave/store/store';
import { databaseFromGrid } from '@weave/core/database';
import { parseCsv } from '@weave/core/csv';
import { useWorkspaceDocs, useNewDoc, journalPath } from './hooks';
import { MenuButton, MenuDivider, MenuItem, PromptDialog, Confirm, pickFile, toast } from './ui';
import { mdToBlocks } from '@weave/core/markdown';

export function WeaveLogo({ size = 22 }: { size?: number }) {
  return (
    <svg className="weave-logo" width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <path d={WEAVE_MARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The "weave" wordmark (replaces typeset text, so it keeps the brand letterforms). */
export function WeaveWordmark({ height = 18 }: { height?: number }) {
  return (
    <svg
      className="weave-wordmark"
      height={height}
      width={(height * WEAVE_WORDMARK_WIDTH) / 40}
      viewBox={`0 0 ${WEAVE_WORDMARK_WIDTH} 40`}
      role="img"
      aria-label="Weave"
    >
      <path d={WEAVE_WORDMARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Import a Markdown file (tables become databases) or a CSV / TSV file (a doc holding one database). */
export async function importMarkdownFile(navigate: (p: string) => void) {
  const f = await pickFile('.md,.markdown,.txt,.csv,.tsv,text/markdown,text/plain,text/csv');
  if (!f) return;
  const text = await f.text();
  const s = useStore.getState();
  const name = f.name.replace(/\.(md|markdown|txt|csv|tsv)$/i, '');
  let id: string;
  if (/\.(csv|tsv)$/i.test(f.name)) {
    const db = databaseFromGrid(parseCsv(text), name);
    id = s.createDoc({ title: name, blocks: [newBlock('database', '', { db }), newBlock()] });
    toast(`Imported ${db.rows.length} rows from “${f.name}”`);
  } else {
    const titles = new Map(Object.values(s.docs).map((d) => [d.title.toLowerCase(), d.id] as const));
    const { title, blocks } = mdToBlocks(text, (t) => titles.get(t.toLowerCase()), { tablesAs: 'database' });
    id = s.createDoc({ title: title ?? name, blocks });
    toast(`Imported “${f.name}”`);
  }
  navigate(`/doc/${id}`);
}

export type SettingsTab = 'appearance' | 'workspace' | 'shortcuts';

export function Sidebar({ onSearch, onSettings }: { onSearch: () => void; onSettings: (tab?: SettingsTab) => void }) {
  const navigate = useNavigate();
  const newDoc = useNewDoc();
  const openDoc = useOpenDoc();
  const workspaces = useStore((s) => s.workspaces);
  const currentId = useStore((s) => s.currentWorkspaceId);
  const collections = useStore((s) => s.collections);
  const recent = useStore((s) => s.recent);
  const allDocs = useStore((s) => s.docs);
  const tags = useStore((s) => s.tags);
  const docs = useWorkspaceDocs();
  const trashCount = useWorkspaceDocs(true).filter((d) => d.trashed).length;
  const current = currentId ? workspaces[currentId] : null;
  const favorites = docs.filter((d) => d.favorite).sort((a, b) => a.title.localeCompare(b.title));
  const myCollections = Object.values(collections).filter((c) => c.workspaceId === currentId);
  const recentDocs = recent.map((id) => allDocs[id]).filter((d) => d && d.workspaceId === currentId && !d.trashed).slice(0, 5);
  const journalCount = docs.filter((d) => d.journal).length;
  const templates = docs.filter((d) => d.template).sort((a, b) => a.title.localeCompare(b.title));
  const tagCount = Object.values(tags).filter((t) => t.workspaceId === currentId).length;
  const [dialog, setDialog] = useState<null | { kind: 'new-ws' } | { kind: 'new-col' } | { kind: 'rename-col'; id: string; name: string } | { kind: 'delete-col'; id: string; name: string }>(null);

  const docLink = (d: (typeof docs)[number]) => (
    <NavLink
      key={d.id}
      to={`/doc/${d.id}`}
      className="nav-item sub"
      onClick={(e) => openDoc(d.id, e)}
      data-doc-drop=""
      // dropping blocks dragged from another doc copies them to the end of this one
      onDragOver={(e) => {
        if (!canCopyToDoc(d.id)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        hideDropLine();
        e.currentTarget.classList.add('drop-into');
      }}
      onDragLeave={(e) => e.currentTarget.classList.remove('drop-into')}
      onDrop={(e) => {
        e.currentTarget.classList.remove('drop-into');
        if (!canCopyToDoc(d.id)) return;
        e.preventDefault();
        const n = copyDraggedToDoc(d.id);
        if (n) toast(`Copied ${n} block${n === 1 ? '' : 's'} to “${d.title || 'Untitled'}”`);
      }}
    >
      <DocIcon doc={d} size={16} />
      <span className="truncate">{d.title || 'Untitled'}</span>
    </NavLink>
  );
  const count = (n: number) => (n > 0 ? <span className="count">{n}</span> : null);

  return (
    <aside className="sidebar">
      <div className="brand-row">
        <WeaveLogo size={26} />
        <WeaveWordmark height={17} />
        <div className="spacer" />
        <button className="icon-btn collapse-btn" title="Collapse sidebar (⌘\\)" onClick={() => useStore.getState().setSettings({ sidebarOpen: false })}>
          <ChevronsLeft size={16} />
        </button>
      </div>

      <div className="create-row">
        <button className="create-btn new-doc" onClick={() => newDoc()}>
          <PlusCircle size={18} /> Create
        </button>
        <MenuButton className="create-more" align="end" title="More ways to create" button={<ChevronDown size={16} />}>
          {(close) => (
            <div className="menu" style={{ minWidth: 220 }}>
              <MenuItem icon={FilePlus2} label="New doc" onClick={() => (newDoc(), close())} />
              <MenuItem icon={Presentation} label="New whiteboard" onClick={() => (newDoc({ mode: 'edgeless' }), close())} />
              <MenuItem icon={CalendarDays} label="Today’s journal" onClick={() => (navigate(journalPath()), close())} />
              <MenuDivider />
              <div className="menu-title">New from template</div>
              {templates.map((t) => (
                <MenuItem
                  key={t.id}
                  icon={LayoutTemplate}
                  label={<span className="truncate">{t.title || 'Untitled'}</span>}
                  onClick={() => {
                    close();
                    const id = useStore.getState().duplicateDoc(t.id, { fromTemplate: true });
                    if (id) navigate(`/doc/${id}`);
                  }}
                />
              ))}
              {!templates.length && <div className="nav-empty">Tick “Template” in a doc’s Info to use it here</div>}
              <MenuDivider />
              <MenuItem icon={Import} label="Import Markdown / CSV" onClick={() => (close(), importMarkdownFile(navigate))} />
            </div>
          )}
        </MenuButton>
      </div>

      <div className="sidebar-scroll">
        <nav className="nav-section">
          <div className="nav-section-title">General</div>
          <button className="nav-item search-btn" onClick={onSearch}>
            <Search size={18} />
            <span>Search</span>
            <kbd>⌘K</kbd>
          </button>
          <NavLink to="/all" className="nav-item">
            <Files size={18} /> All docs {count(docs.length)}
          </NavLink>
          <button className="nav-item" onClick={() => navigate(journalPath())}>
            <CalendarDays size={18} /> Journals {count(journalCount)}
          </button>
          <NavLink to="/tags" className="nav-item">
            <TagIcon size={18} /> Tags {count(tagCount)}
          </NavLink>
        </nav>

        <div className="nav-section">
          <div className="nav-section-title">Favorites</div>
          {favorites.length ? favorites.map(docLink) : <div className="nav-empty">Star a doc to pin it here</div>}
        </div>

        <div className="nav-section">
          <div className="nav-section-title ws-title">
            <MenuButton
              className="ws-switcher"
              title="Switch workspace"
              button={
                <>
                  <span className="truncate">{current?.name ?? 'Workspace'}</span>
                  <ChevronDown size={13} />
                </>
              }
            >
              {(close) => (
                <div className="menu" style={{ minWidth: 240 }}>
                  <div className="menu-title">Workspaces</div>
                  {Object.values(workspaces).map((w) => (
                    <MenuItem
                      key={w.id}
                      label={
                        <span className="ws-row">
                          <span className="ws-avatar sm" style={{ background: w.color }}>
                            {w.name[0]?.toUpperCase()}
                          </span>
                          {w.name}
                        </span>
                      }
                      checked={w.id === currentId}
                      onClick={() => {
                        useStore.getState().setCurrentWorkspace(w.id);
                        navigate('/all');
                        close();
                      }}
                    />
                  ))}
                  <MenuDivider />
                  <MenuItem icon={Plus} label="New workspace" onClick={() => (setDialog({ kind: 'new-ws' }), close())} />
                  <MenuItem icon={SettingsIcon} label="Workspace settings" onClick={() => (onSettings('workspace'), close())} />
                </div>
              )}
            </MenuButton>
            <button className="icon-btn sm add-btn" title="New collection" onClick={() => setDialog({ kind: 'new-col' })}>
              <Plus size={14} />
            </button>
          </div>
          {myCollections.map((c) => (
            <div key={c.id} className="nav-row">
              <NavLink to={`/collection/${c.id}`} className="nav-item sub">
                <Folder size={16} />
                <span className="truncate">{c.name}</span>
                <span className="count">{c.docIds.filter((id) => allDocs[id] && !allDocs[id].trashed).length}</span>
              </NavLink>
              <MenuButton className="icon-btn sm row-more" button={<Pencil size={12} />} title="Collection options">
                {(close) => (
                  <div className="menu">
                    <MenuItem icon={Pencil} label="Rename" onClick={() => (setDialog({ kind: 'rename-col', id: c.id, name: c.name }), close())} />
                    <MenuItem icon={Trash2} danger label="Delete" onClick={() => (setDialog({ kind: 'delete-col', id: c.id, name: c.name }), close())} />
                  </div>
                )}
              </MenuButton>
            </div>
          ))}
          {!myCollections.length && <div className="nav-empty">Group docs into collections with +</div>}
        </div>

        {recentDocs.length > 0 && (
          <div className="nav-section">
            <div className="nav-section-title">
              <span className="row-gap">
                <Clock size={12} /> Recent
              </span>
            </div>
            {recentDocs.map(docLink)}
          </div>
        )}
      </div>

      <div className="sidebar-bottom">
        <NavLink to="/trash" className="nav-item">
          <Trash2 size={18} /> Trash {count(trashCount)}
        </NavLink>
        <button className="nav-item" onClick={() => importMarkdownFile(navigate)}>
          <Import size={18} /> Import Markdown / CSV
        </button>
        <button className="nav-item" onClick={() => onSettings('shortcuts')}>
          <HelpCircle size={18} /> Get help
        </button>
        <button className="nav-item" onClick={() => onSettings()}>
          <SettingsIcon size={18} /> Settings
        </button>
      </div>

      {dialog?.kind === 'new-ws' && (
        <PromptDialog
          title="New workspace"
          placeholder="Workspace name"
          confirmLabel="Create"
          onSubmit={(name) => {
            useStore.getState().createWorkspace(name);
            navigate('/all');
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'new-col' && (
        <PromptDialog
          title="New collection"
          placeholder="Collection name"
          confirmLabel="Create"
          onSubmit={(name) => navigate(`/collection/${useStore.getState().createCollection(currentId!, name)}`)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'rename-col' && (
        <PromptDialog
          title="Rename collection"
          initial={dialog.name}
          onSubmit={(name) => useStore.getState().renameCollection(dialog.id, name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete-col' && (
        <Confirm
          title="Delete collection?"
          message={`“${dialog.name}” will be removed. The docs inside it are kept.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            useStore.getState().deleteCollection(dialog.id);
            navigate('/all');
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </aside>
  );
}
