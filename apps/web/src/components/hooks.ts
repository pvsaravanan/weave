import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useStore, type CreateDocOptions } from '@weave/store/store';
import type { Doc } from '@weave/model/types';
import { htmlToText, docRefsIn } from '@weave/core/html';
import { isoDay } from '@weave/core/date';
import { databaseText } from '@weave/core/database';

export function useWorkspaceDocs(includeTrashed = false): Doc[] {
  const docs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  return useMemo(
    () => Object.values(docs).filter((d) => d.workspaceId === wid && (includeTrashed || !d.trashed)),
    [docs, wid, includeTrashed],
  );
}

export function useNewDoc() {
  const navigate = useNavigate();
  return (opts: CreateDocOptions = {}) => {
    const id = useStore.getState().createDoc(opts);
    navigate(`/doc/${id}`);
    return id;
  };
}

/** The journal entry for a day, if one exists in the current workspace. */
export function findJournal(day: string): Doc | undefined {
  const s = useStore.getState();
  return Object.values(s.docs).find((d) => d.workspaceId === s.currentWorkspaceId && d.journal === day && !d.trashed);
}

/**
 * Where to go for a day's journal: its entry, or a draft page that creates nothing until you
 * type (so browsing the calendar leaves no empty docs behind).
 */
export function journalPath(day = isoDay()): string {
  const existing = findJournal(day);
  return existing ? `/doc/${existing.id}` : `/journal/${day}`;
}

/** Whether a doc holds anything a person wrote or added (used to tell real journal entries from empty ones). */
export function docHasContent(d: Doc): boolean {
  return docPlainText(d).trim().length > 0 || !!d.attachments?.length || !!d.comments?.length || d.elements.some((e) => e.type !== 'note');
}

/** Get or create a day's journal entry (creates a doc — prefer journalPath for navigation). */
export function openJournal(day = isoDay()): string {
  const s = useStore.getState();
  const existing = Object.values(s.docs).find(
    (d) => d.workspaceId === s.currentWorkspaceId && d.journal === day && !d.trashed,
  );
  return existing?.id ?? s.createDoc({ journal: day });
}

export function docPlainText(d: Doc): string {
  const parts: string[] = [];
  for (const e of d.elements) {
    if (e.type === 'note') for (const b of e.blocks) {
      if (b.type === 'code' || b.type === 'equation') parts.push(b.text);
      else if (b.type === 'table') parts.push((b.rows ?? []).flat().map(htmlToText).join(' '));
      else if (b.type === 'database' && b.db) parts.push(databaseText(b.db));
      else if (b.type === 'file') parts.push(b.file?.name ?? '');
      else if (b.type === 'bookmark') parts.push(`${b.caption ?? ''} ${b.url ?? ''}`);
      else if (b.type === 'quote' && b.caption) parts.push(htmlToText(b.text), b.caption);
      else parts.push(htmlToText(b.text));
    }
    else if (e.type === 'shape' || e.type === 'text') parts.push(e.text);
    else if (e.type === 'frame') parts.push(e.title);
  }
  for (const c of d.comments ?? []) parts.push(c.text);
  for (const a of d.attachments ?? []) parts.push(a.name);
  return parts.filter(Boolean).join('\n');
}

export function docLinksTo(d: Doc, targetId: string): boolean {
  for (const e of d.elements) {
    if (e.type !== 'note') continue;
    for (const b of e.blocks) {
      if (b.type === 'linked' && b.docId === targetId) return true;
      if (b.text && docRefsIn(b.text).includes(targetId)) return true;
      if (b.rows?.some((r) => r.some((c) => docRefsIn(c).includes(targetId)))) return true;
      if (b.db) {
        const rel = b.db.columns.filter((c) => c.type === 'relation').map((c) => c.id);
        for (const r of b.db.rows) {
          if (r.docId === targetId) return true;
          if (rel.some((c) => Array.isArray(r.cells[c]) && (r.cells[c] as string[]).includes(targetId))) return true;
        }
      }
    }
  }
  return false;
}
