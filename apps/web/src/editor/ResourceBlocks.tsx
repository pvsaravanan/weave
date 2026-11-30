import { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Globe,
  Link2,
  Maximize2,
  SlidersHorizontal,
  Minimize2,
  Paperclip,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import type { Block, DbAttachment } from '@weave/model/types';
import { blockOps } from '@weave/store/ops';
import { newBlock } from '@weave/store/store';
import { downloadAttachment, fileBlob, formatBytes, putFile } from '@weave/store/files';
import { useFileUrl } from '../components/useFileUrl';
import { pickFile, toast } from '../components/ui';
import type { BlockProps } from './Block';
import { PdfPages } from './PdfPages';
import { safeUrl } from '@weave/core/html';

/* ---------- what a file is, and how it can be previewed ---------- */

export type PreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | null;

const ext = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'xml', 'yml', 'yaml', 'ts', 'tsx', 'js', 'jsx', 'py', 'rs', 'go', 'java', 'c', 'h', 'cpp', 'css', 'sql', 'sh', 'toml', 'ini']);
/** larger text files are offered as a download only */
export const MAX_TEXT_PREVIEW = 512 * 1024;

export function previewKind(f: Pick<DbAttachment, 'name' | 'type' | 'size'>): PreviewKind {
  const t = f.type.toLowerCase();
  if (t === 'application/pdf' || (!t.startsWith('text/') && ext(f.name) === 'pdf')) return 'pdf';
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if ((t.startsWith('text/') && t !== 'text/html') || t === 'application/json' || TEXT_EXT.has(ext(f.name)))
    return f.size <= MAX_TEXT_PREVIEW ? 'text' : null;
  return null;
}

/** Previewable files open inline by default; everything else as a compact card. */
export const defaultView = (f: DbAttachment): 'card' | 'preview' => (previewKind(f) && previewKind(f) !== 'text' ? 'preview' : 'card');

function iconFor(f: DbAttachment): LucideIcon {
  const k = previewKind(f);
  if (k === 'pdf') return FileText;
  if (k === 'image') return FileImage;
  if (k === 'video') return FileVideo;
  if (k === 'audio') return FileAudio;
  const e = ext(f.name);
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz'].includes(e)) return FileArchive;
  if (['xls', 'xlsx', 'csv', 'tsv', 'numbers', 'ods'].includes(e)) return FileSpreadsheet;
  if (k === 'text') return FileCode;
  return FileIcon;
}

function kindLabel(f: DbAttachment): string {
  const k = previewKind(f);
  if (k === 'pdf') return 'PDF';
  const e = ext(f.name);
  return e ? e.toUpperCase() : k ? k[0].toUpperCase() + k.slice(1) : 'File';
}

/** The stored bytes as a Blob URL with a type the browser renders safely (never HTML/SVG documents in a frame or tab). */
function usePreviewUrl(f: DbAttachment | undefined, kind: PreviewKind): string | null {
  const stored = useFileUrl(kind && kind !== 'pdf' ? f?.id : undefined);
  const [pdf, setPdf] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== 'pdf' || !f) return;
    let url: string | null = null;
    let live = true;
    void fileBlob(f.id).then((b) => {
      if (!b || !live) return;
      // force the PDF type so the frame always uses the PDF viewer, whatever the file claimed
      url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
      setPdf(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [f?.id, kind]);
  return kind === 'pdf' ? pdf : stored;
}

/* ---------- turning dropped / pasted files into blocks ---------- */

/** Images become image blocks (as before); any other file is stored and becomes a file block. */
export async function filesToBlocks(files: File[]): Promise<Block[]> {
  const out: Block[] = [];
  for (const f of files) {
    try {
      // images and other files alike go to the file store; the block only references them
      const file = await putFile(f);
      if (f.type.startsWith('image/')) out.push(newBlock('image', '', { file }));
      else out.push(newBlock('file', '', { file, view: defaultView(file) }));
    } catch (err) {
      toast(err instanceof Error ? err.message : `Couldn’t add “${f.name}”`);
    }
  }
  return out;
}

export async function pickAndStore(accept = ''): Promise<DbAttachment | null> {
  const f = await pickFile(accept);
  if (!f) return null;
  try {
    return await putFile(f);
  } catch (err) {
    toast(err instanceof Error ? err.message : `Couldn’t add “${f.name}”`);
    return null;
  }
}

/* ---------- File block (card or inline preview) ---------- */

const MIN_H = 200;
const MAX_H = 1400;
const PDF_H = 560;
const TEXT_H = 320;

export function FileBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const f = block.file;
  const [over, setOver] = useState(false);
  const setFile = (file: DbAttachment) => ops.update(block.id, { file, view: defaultView(file), height: undefined });

  if (!f) {
    const pdfOnly = block.view === 'preview';
    return (
      <div
        className={`file-empty${over ? ' over' : ''}`}
        contentEditable={false}
        onDragOver={(e) => {
          if (readOnly || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={async (e) => {
          const file = e.dataTransfer.files[0];
          if (!file) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          try {
            setFile(await putFile(file));
          } catch (err) {
            toast(err instanceof Error ? err.message : `Couldn’t add “${file.name}”`);
          }
        }}
      >
        {pdfOnly ? <FileText size={18} /> : <Paperclip size={18} />}
        <button
          className="btn"
          disabled={readOnly}
          onClick={async () => {
            const file = await pickAndStore(pdfOnly ? 'application/pdf,.pdf' : '');
            if (file) setFile(file);
          }}
        >
          {pdfOnly ? 'Upload PDF' : 'Upload file'}
        </button>
        <span className="file-empty-hint">or drop {pdfOnly ? 'a PDF' : 'a file'} here · up to 25 MB</span>
      </div>
    );
  }

  const kind = previewKind(f);
  const preview = block.view === 'preview' && !!kind;
  return (
    <div className={`file-block${preview ? ' is-preview' : ''}`} contentEditable={false} data-kind={kind ?? 'other'}>
      <FileHeader block={block} file={f} kind={kind} preview={preview} readOnly={readOnly} onView={(view) => ops.update(block.id, { view })} onTools={() => ops.update(block.id, { pdfTools: !block.pdfTools })} onReplace={setFile} />
      {preview && <FilePreview block={block} file={f} kind={kind} readOnly={readOnly} onHeight={(height) => ops.update(block.id, { height })} />}
    </div>
  );
}

function FileHeader({
  block,
  file,
  kind,
  preview,
  readOnly,
  onView,
  onTools,
  onReplace,
}: {
  block: Block;
  file: DbAttachment;
  kind: PreviewKind;
  preview: boolean;
  readOnly?: boolean;
  onView: (v: 'card' | 'preview') => void;
  onTools: () => void;
  onReplace: (f: DbAttachment) => void;
}) {
  const Icon = iconFor(file);
  // only types the browser shows inertly get a tab (an SVG or HTML blob would run as this app)
  const tabSafe = kind === 'pdf' || kind === 'video' || kind === 'audio' || (kind === 'image' && !file.type.includes('svg'));
  const url = usePreviewUrl(file, tabSafe ? kind : null);
  const download = async () => {
    if (!(await downloadAttachment(file))) toast(`“${file.name}” is missing from this browser’s storage`);
  };
  return (
    <div className="file-head">
      <span className="file-icon" data-kind={kind ?? 'other'}>
        <Icon size={preview ? 16 : 20} />
      </span>
      <button className="file-meta" title={kind ? (preview ? 'Show as card' : 'Preview') : 'Download'} onClick={() => (kind ? onView(preview ? 'card' : 'preview') : void download())}>
        <span className="file-name">{file.name}</span>
        <span className="file-sub">
          {kindLabel(file)} · {formatBytes(file.size)}
        </span>
      </button>
      <span className="file-actions">
        {kind === 'pdf' && preview && !readOnly && (
          <button
            className={`icon-btn sm${block.pdfTools ? ' active' : ''}`}
            title={block.pdfTools ? 'Hide PDF tools' : 'Show PDF tools'}
            aria-label={block.pdfTools ? 'Hide PDF tools' : 'Show PDF tools'}
            aria-pressed={!!block.pdfTools}
            onClick={onTools}
          >
            <SlidersHorizontal size={14} />
          </button>
        )}
        {kind && (
          <button className="icon-btn sm" title={preview ? 'Show as card' : 'Preview'} aria-label={preview ? 'Show as card' : 'Preview'} onClick={() => onView(preview ? 'card' : 'preview')}>
            {preview ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        )}
        {url && (
          <a className="icon-btn sm" title="Open in new tab" aria-label="Open in new tab" href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} />
          </a>
        )}
        <button className="icon-btn sm" title="Download" aria-label="Download" onClick={() => void download()}>
          <Download size={14} />
        </button>
        {!readOnly && (
          <button
            className="icon-btn sm"
            title="Replace file"
            aria-label="Replace file"
            onClick={async () => {
              const f = await pickAndStore(block.file && previewKind(block.file) === 'pdf' ? 'application/pdf,.pdf' : '');
              if (f) onReplace(f);
            }}
          >
            <RefreshCw size={13} />
          </button>
        )}
      </span>
    </div>
  );
}

function FilePreview({
  block,
  file,
  kind,
  readOnly,
  onHeight,
}: {
  block: Block;
  file: DbAttachment;
  kind: PreviewKind;
  readOnly?: boolean;
  onHeight: (h: number) => void;
}) {
  const url = usePreviewUrl(file, kind === 'text' ? null : kind);
  const [text, setText] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const resizable = kind === 'pdf' || kind === 'text';
  const [h, setH] = useState(block.height ?? (kind === 'pdf' ? PDF_H : TEXT_H));
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => setH(block.height ?? (kind === 'pdf' ? PDF_H : TEXT_H)), [block.height, kind]);

  useEffect(() => {
    let live = true;
    void fileBlob(file.id).then(async (b) => {
      if (!live) return;
      if (!b) return setMissing(true);
      if (kind === 'text') setText(await b.text());
    });
    return () => {
      live = false;
    };
  }, [file.id, kind]);

  if (missing) return <div className="file-missing">This file isn’t in this browser’s storage any more.</div>;

  let body: React.ReactNode = <div className="file-loading" />;
  if (kind === 'pdf' && !block.pdfTools) {
    // just the pages: drawn with pdf.js so it looks the same in every browser
    body = <PdfPages fileId={file.id} name={file.name} />;
  } else if (kind === 'pdf' && url) {
    // the browser's own viewer, with its toolbar (page controls, zoom, search, print)
    body = <iframe className="file-pdf" src={`${url}#view=FitH`} title={file.name} />;
  }
  else if (kind === 'image' && url) body = <img className="file-img" src={url} alt={file.name} draggable={false} />;
  else if (kind === 'video' && url) body = <video className="file-video" src={url} controls preload="metadata" />;
  else if (kind === 'audio' && url) body = <audio className="file-audio" src={url} controls preload="metadata" />;
  else if (kind === 'text' && text != null) body = <pre className="file-text">{text}</pre>;

  return (
    // PDFs get a fixed, resizable height; text shrinks to fit and the handle sets its maximum
    <div className="file-preview" ref={bodyRef} style={kind === 'pdf' ? { height: h } : kind === 'text' ? { maxHeight: h } : undefined}>
      {body}
      {resizable && !readOnly && (
        <div
          className="file-resize"
          title="Drag to resize"
          role="separator"
          aria-orientation="horizontal"
          onPointerDown={(e) => {
            e.preventDefault();
            const startY = e.clientY;
            const body = bodyRef.current;
            // on the whiteboard the block is scaled by the zoom: convert screen pixels to block pixels
            const k = body && body.offsetHeight ? body.getBoundingClientRect().height / body.offsetHeight || 1 : 1;
            const startH = kind === 'text' ? Math.round(body?.offsetHeight ?? h) : h;
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            bodyRef.current?.classList.add('resizing');
            let cur = startH;
            const move = (ev: PointerEvent) => {
              cur = Math.max(MIN_H, Math.min(MAX_H, Math.round(startH + (ev.clientY - startY) / k)));
              setH(cur);
            };
            const up = () => {
              el.removeEventListener('pointermove', move);
              el.removeEventListener('pointerup', up);
              el.removeEventListener('pointercancel', up);
              bodyRef.current?.classList.remove('resizing');
              if (cur !== startH) onHeight(cur);
            };
            el.addEventListener('pointermove', move);
            el.addEventListener('pointerup', up);
            el.addEventListener('pointercancel', up);
          }}
        />
      )}
    </div>
  );
}

/* ---------- Bookmark (web resource card) ---------- */

/** "example.com/x" → "https://example.com/x"; anything that isn't http(s) is rejected. */
export function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch {
    return null;
  }
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** A readable default title from the URL itself (nothing is fetched: Weave stays offline). */
export function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return last ? last[0].toUpperCase() + last.slice(1) : u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function BookmarkBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  // unsafe URLs (e.g. javascript:) from imported data are shown as text, never as a link
  const link = safeUrl(block.url, 'link');
  if (!block.url) {
    return (
      <form
        className="file-empty bookmark-empty"
        contentEditable={false}
        onSubmit={(e) => {
          e.preventDefault();
          const url = normalizeUrl(draft);
          if (!url) return setBad(true);
          ops.update(block.id, { url, caption: titleFromUrl(url) });
        }}
      >
        <Link2 size={18} />
        <input
          className={`input sm${bad ? ' invalid' : ''}`}
          placeholder="Paste a link, e.g. https://example.com/guide"
          value={draft}
          disabled={readOnly}
          autoFocus
          onChange={(e) => (setDraft(e.target.value), setBad(false))}
        />
        <button className="btn" disabled={readOnly || !draft.trim()}>
          Add bookmark
        </button>
        {bad && <span className="file-empty-hint error">Enter a web address (http or https)</span>}
      </form>
    );
  }
  return (
    <div className="bookmark-card" contentEditable={false}>
      <span className="file-icon">
        <Globe size={18} />
      </span>
      <div className="bookmark-body">
        <input
          className="bookmark-title"
          value={block.caption ?? ''}
          placeholder={titleFromUrl(block.url)}
          readOnly={readOnly}
          aria-label="Bookmark title"
          onChange={(e) => ops.update(block.id, { caption: e.target.value })}
        />
        <a className="bookmark-url" href={link} target="_blank" rel="noopener noreferrer" title={block.url}>
          {hostOf(block.url)}
          <span className="bookmark-path">{block.url.replace(/^https?:\/\/(www\.)?[^/]+/, '').replace(/\/$/, '')}</span>
        </a>
      </div>
      <a className="icon-btn sm" href={link} target="_blank" rel="noopener noreferrer" title="Open link" aria-label="Open link">
        <ExternalLink size={14} />
      </a>
    </div>
  );
}
