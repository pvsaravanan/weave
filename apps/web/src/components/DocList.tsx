import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Copy,
  FileText,
  FolderPlus,
  MoreHorizontal,
  Presentation,
  RotateCcw,
  Star,
  Trash2,
  CalendarDays,
  X,
} from 'lucide-react';
import type { Doc } from '@weave/model/types';
import { useStore } from '@weave/store/store';
import { formatTime, timeBucket } from '@weave/core/date';
import { MenuButton, MenuDivider, MenuItem, Confirm, toast } from './ui';
import { docPlainText } from './hooks';
import { RecordMeta } from '../editor/RecordExtras';

export type SortKey = 'updated' | 'created' | 'title';

export function TagChip({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const tag = useStore((s) => s.tags[id]);
  if (!tag) return null;
  return (
    <span className="tag-chip" style={{ ['--tag' as string]: tag.color }}>
      {tag.name}
      {onRemove && (
        <button onClick={onRemove} aria-label={`Remove ${tag.name}`}>
          <X size={11} />
        </button>
      )}
    </span>
  );
}

export function DocRowMenu({ doc, onAction }: { doc: Doc; onAction?: () => void }) {
  const navigate = useNavigate();
  const collections = useStore((s) => s.collections);
  const mine = Object.values(collections).filter((c) => c.workspaceId === doc.workspaceId);
  const s = useStore.getState();
  return (
    <MenuButton className="icon-btn row-more" align="end" button={<MoreHorizontal size={16} />} title="More">
      {(close) => (
        <div className="menu" style={{ minWidth: 220 }}>
          <MenuItem
            icon={Star}
            label={doc.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => {
              s.updateDoc(doc.id, (d) => void (d.favorite = !d.favorite), { history: false, touch: false });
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
                <MenuItem
                  key={c.id}
                  icon={FolderPlus}
                  label={c.name}
                  checked={c.docIds.includes(doc.id)}
                  onClick={() => s.toggleInCollection(c.id, doc.id)}
                />
              ))}
            </>
          )}
          <MenuDivider />
          <MenuItem
            icon={Trash2}
            danger
            label="Move to trash"
            onClick={() => {
              s.trashDoc(doc.id);
              close();
              onAction?.();
              toast(`Moved “${doc.title || 'Untitled'}” to trash`, { label: 'Undo', run: () => s.restoreDoc(doc.id) });
            }}
          />
        </div>
      )}
    </MenuButton>
  );
}

export function DocList({
  docs,
  trash,
  empty,
  group = true,
  extraAction,
}: {
  docs: Doc[];
  trash?: boolean;
  empty?: React.ReactNode;
  group?: boolean;
  extraAction?: (d: Doc) => React.ReactNode;
}) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortKey>('updated');
  const [filter, setFilter] = useState<'all' | 'page' | 'edgeless'>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | { ids: string[] }>(null);

  const list = useMemo(() => {
    const f = docs.filter((d) => filter === 'all' || d.mode === filter);
    return f.sort((a, b) =>
      sort === 'title'
        ? (a.title || 'Untitled').localeCompare(b.title || 'Untitled')
        : sort === 'created'
          ? b.createdAt - a.createdAt
          : b.updatedAt - a.updatedAt,
    );
  }, [docs, sort, filter]);

  const groups = useMemo(() => {
    if (!group || sort === 'title') return [['', list]] as [string, Doc[]][];
    const map = new Map<string, Doc[]>();
    for (const d of list) {
      const k = timeBucket(sort === 'created' ? d.createdAt : d.updatedAt);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(d);
    }
    return [...map.entries()];
  }, [list, group, sort]);

  const s = useStore.getState();
  const toggle = (id: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (!docs.length) return <div className="empty-state">{empty ?? 'No docs yet'}</div>;

  return (
    <div className="doc-list">
      <div className="list-controls">
        <div className="segmented">
          {(['all', 'page', 'edgeless'] as const).map((f) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'page' ? 'Docs' : 'Whiteboards'}
            </button>
          ))}
        </div>
        <div className="spacer" />
        {selected.size > 0 && (
          <div className="bulk">
            <span>{selected.size} selected</span>
            {trash ? (
              <>
                <button className="btn sm" onClick={() => (selected.forEach((id) => s.restoreDoc(id)), setSelected(new Set()))}>
                  <RotateCcw size={14} /> Restore
                </button>
                <button className="btn sm btn-danger" onClick={() => setConfirm({ ids: [...selected] })}>
                  <Trash2 size={14} /> Delete
                </button>
              </>
            ) : (
              <button
                className="btn sm"
                onClick={() => {
                  const ids = [...selected];
                  ids.forEach((id) => s.trashDoc(id));
                  setSelected(new Set());
                  toast(`Moved ${ids.length} doc${ids.length > 1 ? 's' : ''} to trash`, {
                    label: 'Undo',
                    run: () => ids.forEach((id) => s.restoreDoc(id)),
                  });
                }}
              >
                <Trash2 size={14} /> Move to trash
              </button>
            )}
            <button className="btn sm" onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
        )}
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
          <option value="updated">Last edited</option>
          <option value="created">Created</option>
          <option value="title">Title</option>
        </select>
      </div>

      {groups.map(([label, items]) => (
        <section key={label}>
          {label && <div className="list-group">{label}</div>}
          {items.map((d) => {
            const preview = docPlainText(d).slice(0, 120).replace(/\n/g, ' · ');
            return (
              <div
                key={d.id}
                className={`doc-row${selected.has(d.id) ? ' selected' : ''}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button, input, .popover')) return;
                  if (e.metaKey || e.ctrlKey || e.shiftKey || selected.size) toggle(d.id);
                  // trashed docs open read-only, with a banner to restore or delete them
                  else navigate(`/doc/${d.id}`);
                }}
              >
                <input
                  type="checkbox"
                  className="row-check"
                  checked={selected.has(d.id)}
                  onChange={() => toggle(d.id)}
                  aria-label="Select doc"
                />
                <span className="row-icon">
                  {d.journal ? <CalendarDays size={18} /> : d.mode === 'edgeless' ? <Presentation size={18} /> : <FileText size={18} />}
                </span>
                <div className="row-main">
                  <div className="row-title truncate">{d.title || 'Untitled'}</div>
                  {preview && <div className="row-preview truncate">{preview}</div>}
                </div>
                <RecordMeta attachments={d.attachments} comments={d.comments} />
                <div className="row-tags">
                  {d.tags.slice(0, 3).map((t) => (
                    <TagChip key={t} id={t} />
                  ))}
                </div>
                <div className="row-time">{formatTime(sort === 'created' ? d.createdAt : d.updatedAt)}</div>
                {extraAction?.(d)}
                {trash ? (
                  <div className="row-actions">
                    <button className="icon-btn" title="Restore" onClick={() => s.restoreDoc(d.id)}>
                      <RotateCcw size={16} />
                    </button>
                    <button className="icon-btn danger" title="Delete permanently" onClick={() => setConfirm({ ids: [d.id] })}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="row-actions">
                    <button
                      className={`icon-btn${d.favorite ? ' fav' : ''}`}
                      title={d.favorite ? 'Unfavorite' : 'Favorite'}
                      onClick={() => s.updateDoc(d.id, (x) => void (x.favorite = !x.favorite), { history: false, touch: false })}
                    >
                      <Star size={16} fill={d.favorite ? 'currentColor' : 'none'} />
                    </button>
                    <DocRowMenu doc={d} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {confirm && (
        <Confirm
          title="Delete permanently?"
          message={`${confirm.ids.length} doc${confirm.ids.length > 1 ? 's' : ''} will be deleted forever. This can't be undone.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            confirm.ids.forEach((id) => s.deleteDoc(id));
            setSelected(new Set());
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
