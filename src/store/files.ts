import { useEffect, useState } from 'react';
import { get as idbGet, set as idbSet, keys as idbKeys, delMany } from 'idb-keyval';
import type { DbAttachment } from './types';
import { uid } from '../lib/id';

/**
 * Attachment bytes, kept in IndexedDB apart from the docs so a large file doesn't make every
 * save of its doc heavy. Rows only hold metadata ({@link DbAttachment}) with the same id.
 */

const PREFIX = 'weave-file:';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

interface StoredFile {
  name: string;
  type: string;
  data: ArrayBuffer;
}

/** Blob → ArrayBuffer (FileReader fallback for environments without Blob.arrayBuffer). */
export function readBytes(b: Blob): Promise<ArrayBuffer> {
  if (typeof b.arrayBuffer === 'function') return b.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(b);
  });
}

/** Store a file's bytes; returns the metadata to keep on the row. */
export async function putFile(file: File | Blob, name = (file as File).name || 'file'): Promise<DbAttachment> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`“${name}” is larger than 25 MB`);
  const id = uid();
  const data = await readBytes(file);
  await idbSet(PREFIX + id, { name, type: file.type || 'application/octet-stream', data } satisfies StoredFile);
  return { id, name, type: file.type || 'application/octet-stream', size: file.size, addedAt: Date.now() };
}

export async function fileBlob(id: string): Promise<Blob | undefined> {
  const f = await idbGet<StoredFile>(PREFIX + id);
  return f ? new Blob([f.data], { type: f.type }) : undefined;
}

const urls = new Map<string, Promise<string | null>>();
/** An object URL for an attachment (cached for the session). */
export function fileUrl(id: string): Promise<string | null> {
  let u = urls.get(id);
  if (!u) {
    u = fileBlob(id).then((b) => (b ? URL.createObjectURL(b) : null));
    urls.set(id, u);
  }
  return u;
}

export function useFileUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (id) void fileUrl(id).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [id]);
  return url;
}

/**
 * Whether a stored file can be opened in a browser tab. A file opened from a blob: URL runs with
 * this app's origin, so only types the browser shows inertly qualify: PDFs, raster images, video
 * and audio. SVG and HTML documents could run scripts with access to all local data.
 */
export function opensSafelyInTab(type: string): boolean {
  const t = type.toLowerCase().split(';')[0].trim();
  if (t === 'application/pdf') return true;
  if (t.startsWith('image/')) return !t.includes('svg') && !t.includes('xml');
  return t.startsWith('video/') || t.startsWith('audio/');
}

export async function downloadAttachment(att: DbAttachment): Promise<boolean> {
  const url = await fileUrl(att.id);
  if (!url) return false;
  const a = document.createElement('a');
  a.href = url;
  a.download = att.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

/** Delete stored files nothing refers to any more (not docs, not undo history). */
export async function gcFiles(referenced: Set<string>): Promise<number> {
  const stale = (await idbKeys())
    .filter((k): k is string => typeof k === 'string' && k.startsWith(PREFIX))
    .filter((k) => !referenced.has(k.slice(PREFIX.length)));
  if (stale.length) await delMany(stale);
  return stale.length;
}

/* ---------- workspace export / import ---------- */

export interface ExportedFile {
  name: string;
  type: string;
  /** base64 */
  data: string;
}

function toBase64(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes.buffer;
}

export async function exportFiles(ids: string[]): Promise<Record<string, ExportedFile>> {
  const out: Record<string, ExportedFile> = {};
  for (const id of ids) {
    const f = await idbGet<StoredFile>(PREFIX + id);
    if (f) out[id] = { name: f.name, type: f.type, data: toBase64(f.data) };
  }
  return out;
}

export async function importFiles(files: Record<string, ExportedFile>): Promise<void> {
  for (const [id, f] of Object.entries(files)) await idbSet(PREFIX + id, { name: f.name, type: f.type, data: fromBase64(f.data) } satisfies StoredFile);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
