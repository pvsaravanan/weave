import { useState } from 'react';
import { Download, File as FileIcon, FileImage, MessageSquare, Paperclip, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { DbAttachment, DbComment } from '@weave/model/types';
import { useStore } from '@weave/store/store';
import { putFile, downloadAttachment, fileUrl, formatBytes, opensSafelyInTab } from '@weave/store/files';
import { useFileUrl } from '../components/useFileUrl';
import { relativeTime } from '@weave/core/date';
import { uid } from '@weave/core/id';
import { Avatar, toast } from '../components/ui';

/*
 * Attachments and comments, shared by database records (the record sheet) and doc pages.
 * Callers own the data and pass change handlers, so each place decides how changes are stored
 * and undone.
 */

/* ---------- attachments ---------- */

function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}

const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toUpperCase().slice(0, 4) : 'FILE');

function AttachmentCard({ att, onRemove }: { att: DbAttachment; onRemove?: () => void }) {
  const isImage = att.type.startsWith('image/');
  const url = useFileUrl(isImage ? att.id : undefined);
  const open = async () => {
    // images and PDFs open in a new tab; anything else downloads — including SVGs, which would
    // run their scripts as this app if opened from a blob: URL
    if (opensSafelyInTab(att.type) && (isImage || att.type === 'application/pdf')) {
      const u = await fileUrl(att.id);
      if (u) window.open(u, '_blank', 'noopener');
      else toast(`“${att.name}” is no longer stored in this browser`);
    } else if (!(await downloadAttachment(att))) toast(`“${att.name}” is no longer stored in this browser`);
  };
  return (
    <div className="attachment" title={att.name}>
      <button className="attachment-main" onClick={open}>
        {isImage && url ? (
          <img className="attachment-thumb" src={url} alt="" />
        ) : (
          <span className={`attachment-icon${att.type === 'application/pdf' ? ' pdf' : ''}`}>
            {isImage ? <FileImage size={18} /> : <FileIcon size={18} />}
            <span>{extOf(att.name)}</span>
          </span>
        )}
        <span className="attachment-text">
          <span className="attachment-name truncate">{att.name}</span>
          <span className="attachment-meta">
            {extOf(att.name)} • {formatBytes(att.size)}
          </span>
        </span>
      </button>
      <span className="attachment-actions">
        <button className="icon-btn sm" title="Download" aria-label={`Download ${att.name}`} onClick={() => void downloadAttachment(att)}>
          <Download size={13} />
        </button>
        {onRemove && (
          <button className="icon-btn sm danger" title="Remove" aria-label={`Remove ${att.name}`} onClick={onRemove}>
            <X size={13} />
          </button>
        )}
      </span>
    </div>
  );
}

export interface AttachmentsProps {
  items: DbAttachment[] | undefined;
  onAdd: (added: DbAttachment[]) => void;
  onRemove: (id: string) => void;
  readOnly?: boolean;
}

/** Attachments of a record or doc: file cards, add (picker or drop), download, remove. */
export function AttachmentsSection({ items, onAdd, onRemove, readOnly }: AttachmentsProps) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const files = items ?? [];
  const add = async (list: File[]) => {
    if (!list.length) return;
    setBusy(true);
    const added: DbAttachment[] = [];
    for (const f of list) {
      try {
        added.push(await putFile(f));
      } catch (e) {
        toast((e as Error).message);
      }
    }
    setBusy(false);
    if (added.length) onAdd(added);
  };
  const downloadAll = async () => {
    for (const a of files) {
      await downloadAttachment(a);
      await new Promise((r) => setTimeout(r, 250)); // browsers throttle bursts of downloads
    }
  };
  return (
    <section
      className={`record-section${over ? ' drop-over' : ''}`}
      onDragOver={(e) => {
        if (readOnly || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (readOnly || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void add(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="record-section-head">
        <span className="row-gap">
          <Paperclip size={15} /> Attachments {files.length > 0 && <span className="tab-count">{files.length}</span>}
        </span>
        {files.length > 1 && (
          <button className="link-btn" onClick={() => void downloadAll()}>
            <Download size={14} /> Download all
          </button>
        )}
      </div>
      <div className="attachments">
        {files.map((a) => (
          <AttachmentCard
            key={a.id}
            att={a}
            onRemove={readOnly ? undefined : () => onRemove(a.id)}
          />
        ))}
        {!readOnly && (
          <button className="attachment-add" title="Add files (or drop them here)" aria-label="Add attachment" disabled={busy} onClick={async () => add(await pickFiles())}>
            {busy ? '…' : <Plus size={18} />}
          </button>
        )}
      </div>
      {!files.length && !readOnly && <div className="record-hint">Drop files here or use + (up to 25 MB each).</div>}
    </section>
  );
}

/* ---------- comments ---------- */

const COMMENT_COLORS = ['#3e63dd', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6', '#0f9d8a', '#d6409f'];
const colorFor = (name: string) => COMMENT_COLORS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COMMENT_COLORS.length];

function CommentItem({ c, onSave, onDelete }: { c: DbComment; onSave?: (text: string) => void; onDelete?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.text);
  return (
    <div className="comment">
      <Avatar name={c.author} color={colorFor(c.author)} size={28} />
      <div className="comment-body">
        <div className="comment-head">
          <span className="comment-author">{c.author}</span>
          <span className="comment-time" title={new Date(c.createdAt).toLocaleString()}>
            {relativeTime(c.createdAt)}
            {c.editedAt ? ' · edited' : ''}
          </span>
          {!editing && (onSave || onDelete) && (
            <span className="comment-actions">
              {onSave && (
                <button className="icon-btn sm" title="Edit" aria-label="Edit comment" onClick={() => (setText(c.text), setEditing(true))}>
                  <Pencil size={12} />
                </button>
              )}
              {onDelete && (
                <button className="icon-btn sm danger" title="Delete" aria-label="Delete comment" onClick={onDelete}>
                  <Trash2 size={12} />
                </button>
              )}
            </span>
          )}
        </div>
        {editing ? (
          <div className="comment-edit">
            <textarea
              className="input comment-input"
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) {
                  onSave?.(text.trim());
                  setEditing(false);
                }
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
            />
            <div className="comment-edit-actions">
              <button className="btn sm" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary sm"
                disabled={!text.trim()}
                onClick={() => {
                  onSave?.(text.trim());
                  setEditing(false);
                }}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className="comment-text">{c.text}</div>
        )}
      </div>
    </div>
  );
}

export interface CommentsProps {
  comments: DbComment[] | undefined;
  onPost: (c: DbComment) => void;
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  readOnly?: boolean;
  /** element id, so a header button can scroll here */
  anchorId?: string;
}

/** Comment thread of a record or doc, signed with the name from Settings. */
export function CommentsSection({ comments: list, onPost, onEdit, onDelete, readOnly, anchorId }: CommentsProps) {
  const [draft, setDraft] = useState('');
  const userName = useStore((s) => s.settings.userName?.trim() || 'You');
  const comments = list ?? [];
  const post = () => {
    const text = draft.trim();
    if (!text) return;
    onPost({ id: uid(), text, author: userName, createdAt: Date.now() });
    setDraft('');
  };
  return (
    <section className="record-section comments" id={anchorId}>
      <div className="record-tabs" role="tablist">
        <span className="record-tab active" role="tab" aria-selected>
          <MessageSquare size={14} /> Comments <span className="tab-count">{comments.length}</span>
        </span>
      </div>
      {comments.map((c) => (
        <CommentItem
          key={c.id}
          c={c}
          onSave={readOnly ? undefined : (text) => onEdit(c.id, text)}
          onDelete={readOnly ? undefined : () => onDelete(c.id)}
        />
      ))}
      {!comments.length && <div className="record-hint">No comments yet.</div>}
      {!readOnly && (
        <div className="comment-composer">
          <Avatar name={userName} color={colorFor(userName)} size={28} />
          <div className="comment-composer-box">
            <textarea
              className="input comment-input"
              placeholder="Write a comment… (⌘↵ to send)"
              value={draft}
              rows={draft.includes('\n') ? 3 : 2}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  post();
                }
              }}
              aria-label="Write a comment"
            />
            <button className="btn btn-primary sm" disabled={!draft.trim()} onClick={post}>
              Comment
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** 📎 / 💬 counts for cards, table rows and doc lists. */
export function RecordMeta({ attachments, comments }: { attachments?: unknown[]; comments?: unknown[] }) {
  const a = attachments?.length ?? 0;
  const c = comments?.length ?? 0;
  if (!a && !c) return null;
  return (
    <span className="record-meta">
      {a > 0 && (
        <span title={`${a} attachment${a === 1 ? '' : 's'}`}>
          <Paperclip size={12} /> {a}
        </span>
      )}
      {c > 0 && (
        <span title={`${c} comment${c === 1 ? '' : 's'}`}>
          <MessageSquare size={12} /> {c}
        </span>
      )}
    </span>
  );
}

