import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FilePlus2, Folder, Presentation, Tag as TagIcon, Trash2, X, Pencil, Plus } from 'lucide-react';
import { useStore } from '@weave/store/store';
import { useWorkspaceDocs, useNewDoc } from '../components/hooks';
import { DocList } from '../components/DocList';
import { Confirm, PromptDialog, Popover } from '../components/ui';
import { PageHeader } from './PageHeader';

export function AllDocsPage() {
  const docs = useWorkspaceDocs();
  const newDoc = useNewDoc();
  return (
    <div className="list-page">
      <PageHeader title="All docs">
        <button className="btn" onClick={() => newDoc({ mode: 'edgeless' })}>
          <Presentation size={15} /> New whiteboard
        </button>
        <button className="btn btn-primary" onClick={() => newDoc()}>
          <FilePlus2 size={15} /> New doc
        </button>
      </PageHeader>
      <div className="list-body">
        <DocList docs={docs} empty={<>No docs yet. <button className="link" onClick={() => newDoc()}>Create one</button></>} />
      </div>
    </div>
  );
}

export function TagsPage() {
  const wid = useStore((s) => s.currentWorkspaceId);
  const tags = useStore((s) => s.tags);
  const docs = useWorkspaceDocs();
  const [creating, setCreating] = useState(false);
  const mine = Object.values(tags).filter((t) => t.workspaceId === wid).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="list-page">
      <PageHeader title="Tags">
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          <Plus size={15} /> New tag
        </button>
      </PageHeader>
      <div className="list-body">
        {mine.length === 0 && <div className="empty-state">No tags yet. Add tags from a doc's properties.</div>}
        <div className="tag-grid">
          {mine.map((t) => (
            <Link key={t.id} to={`/tag/${t.id}`} className="tag-card" style={{ ['--tag' as string]: t.color }}>
              <TagIcon size={16} />
              <span className="truncate">{t.name}</span>
              <span className="count">{docs.filter((d) => d.tags.includes(t.id)).length}</span>
            </Link>
          ))}
        </div>
      </div>
      {creating && (
        <PromptDialog title="New tag" placeholder="Tag name" confirmLabel="Create" onSubmit={(n) => useStore.getState().createTag(wid!, n)} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}

const TAG_COLORS = ['#6E56CF', '#0F9D8A', '#E5484D', '#F76B15', '#FFB224', '#3E63DD', '#D6409F', '#8E8C99'];

export function TagPage() {
  const { tagId } = useParams();
  const navigate = useNavigate();
  const tag = useStore((s) => (tagId ? s.tags[tagId] : undefined));
  const docs = useWorkspaceDocs().filter((d) => tagId && d.tags.includes(tagId));
  const [dialog, setDialog] = useState<null | 'rename' | 'delete'>(null);
  const [colorAnchor, setColorAnchor] = useState<DOMRect | null>(null);
  if (!tag) return <div className="empty-state">Tag not found</div>;
  return (
    <div className="list-page">
      <PageHeader
        title={
          <span className="row-gap">
            <button className="tag-dot" style={{ background: tag.color }} onClick={(e) => setColorAnchor(e.currentTarget.getBoundingClientRect())} title="Change color" />
            {tag.name}
          </span>
        }
      >
        <button className="btn" onClick={() => setDialog('rename')}>
          <Pencil size={15} /> Rename
        </button>
        <button className="btn btn-danger" onClick={() => setDialog('delete')}>
          <Trash2 size={15} /> Delete tag
        </button>
      </PageHeader>
      <div className="list-body">
        <DocList docs={docs} empty="No docs with this tag" />
      </div>
      {colorAnchor && (
        <Popover anchor={colorAnchor} onClose={() => setColorAnchor(null)} className="menu">
          <div className="swatch-grid">
            {TAG_COLORS.map((c) => (
              <button key={c} onClick={() => (useStore.getState().updateTag(tag.id, { color: c }), setColorAnchor(null))}>
                <span className="swatch" style={{ background: c }} />
              </button>
            ))}
          </div>
        </Popover>
      )}
      {dialog === 'rename' && (
        <PromptDialog title="Rename tag" initial={tag.name} onSubmit={(n) => useStore.getState().updateTag(tag.id, { name: n })} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && (
        <Confirm
          title="Delete tag?"
          message={`“${tag.name}” will be removed from ${docs.length} doc${docs.length === 1 ? '' : 's'}. The docs are kept.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            useStore.getState().deleteTag(tag.id);
            navigate('/tags');
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

export function CollectionPage() {
  const { collectionId } = useParams();
  const collection = useStore((s) => (collectionId ? s.collections[collectionId] : undefined));
  const all = useWorkspaceDocs();
  const [adding, setAdding] = useState<DOMRect | null>(null);
  const [q, setQ] = useState('');
  if (!collection) return <div className="empty-state">Collection not found</div>;
  const docs = all.filter((d) => collection.docIds.includes(d.id));
  const s = useStore.getState();
  return (
    <div className="list-page">
      <PageHeader
        title={
          <span className="row-gap">
            <Folder size={18} /> {collection.name}
          </span>
        }
      >
        <button className="btn btn-primary" onClick={(e) => setAdding(e.currentTarget.getBoundingClientRect())}>
          <Plus size={15} /> Add docs
        </button>
      </PageHeader>
      <div className="list-body">
        <DocList
          docs={docs}
          empty="This collection is empty. Add docs with the button above."
          extraAction={(d) => (
            <button className="icon-btn" title="Remove from collection" onClick={() => s.toggleInCollection(collection.id, d.id)}>
              <X size={16} />
            </button>
          )}
        />
      </div>
      {adding && (
        <Popover anchor={adding} align="end" onClose={() => setAdding(null)} className="menu picker">
          <input className="input sm" autoFocus placeholder="Search docs" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="picker-list">
            {all
              .filter((d) => (d.title || 'Untitled').toLowerCase().includes(q.toLowerCase()))
              .slice(0, 50)
              .map((d) => (
                <label key={d.id} className="menu-item">
                  <input type="checkbox" checked={collection.docIds.includes(d.id)} onChange={() => s.toggleInCollection(collection.id, d.id)} />
                  <span className="menu-label truncate">{d.title || 'Untitled'}</span>
                </label>
              ))}
          </div>
        </Popover>
      )}
    </div>
  );
}

export function TrashPage() {
  const wid = useStore((s) => s.currentWorkspaceId);
  const docs = useWorkspaceDocs(true).filter((d) => d.trashed);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="list-page">
      <PageHeader title="Trash">
        {docs.length > 0 && (
          <button className="btn btn-danger" onClick={() => setConfirm(true)}>
            <Trash2 size={15} /> Empty trash
          </button>
        )}
      </PageHeader>
      <div className="list-body">
        <DocList docs={docs} trash group={false} empty="Trash is empty" />
      </div>
      {confirm && (
        <Confirm
          title="Empty trash?"
          message={`${docs.length} doc${docs.length === 1 ? '' : 's'} will be permanently deleted.`}
          confirmLabel="Empty trash"
          danger
          onConfirm={() => useStore.getState().emptyTrash(wid!)}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
