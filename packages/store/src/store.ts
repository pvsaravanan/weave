import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { get as idbGet, keys as idbKeys, getMany, setMany, delMany } from 'idb-keyval';
import type { Block, Collection, Database, DbRow, Doc, DocMode, DocPropDef, DocPropType, NoteElement, PropVisibility, Settings, SurfaceElement, Tag, Workspace } from '@weave/model/types';
import { uid } from '@weave/core/id';
import { formatDay } from '@weave/core/date';
import { setDocLookup } from '@weave/core/database';
import { decodeHistory, encodeHistory } from './historyCodec';
import { copyBlock } from '@weave/core/copy';
import { gcFiles, exportFiles, type ExportedFile } from './files';
import { safeUrl, sanitizeStoredHtml } from '@weave/core/html';

/* ---------- persistence: incremental, per-record IndexedDB ---------- */
/*
 * Each doc is its own record, saved only when it changed (Immer gives a changed doc a new object,
 * so identity comparison finds changes). Workspace-level data is one small "meta" record, and
 * undo history is one record per doc, written only for docs whose history changed.
 */

const META_KEY = 'weave-meta';
const DOC_PREFIX = 'weave-doc:';
const HIST_PREFIX = 'weave-hist:';
/** pre-incremental format: the whole state as one JSON blob, and all history as another */
const LEGACY_STORE_KEY = 'weave-store';
const LEGACY_HISTORY_KEY = 'weave-history';
/** per-doc cap on saved undo history (characters) */
const HISTORY_CHARS_PER_DOC = 8_000_000;

type Meta = Pick<WeaveState, 'workspaces' | 'tags' | 'collections' | 'settings' | 'currentWorkspaceId' | 'recent'>;
const META_FIELDS = ['workspaces', 'tags', 'collections', 'settings', 'currentWorkspaceId', 'recent'] as const;

/**
 * What is in storage (or being written to it), by object identity. `null` marks a doc whose stored
 * copy is unknown (its last write failed), so the next save writes it again — or deletes it, if
 * the doc is gone by then.
 */
const saved: { docs: Map<string, Doc | null>; meta: Partial<Meta> | null } = { docs: new Map(), meta: null };
const dirtyHistory = new Set<string>();
let persistReady = false; // never write before loading, or an empty store would overwrite saved data
let historyLoaded = false;
let legacyToDelete: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let lastFlush: Promise<void> = Promise.resolve();

/* ---------- save status: failures are retried and reported, never silently dropped ---------- */

export type SaveStatus = { ok: true } | { ok: false; error: unknown; quota: boolean };
let saveStatus: SaveStatus = { ok: true };
const saveListeners = new Set<(s: SaveStatus) => void>();
/** consecutive failed writes, for retry backoff */
let failures = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const RETRY_MS = [1000, 3000, 10_000, 30_000];

/** Be told when saving starts failing and when it recovers. Returns an unsubscribe function. */
export function onSaveStatus(fn: (s: SaveStatus) => void): () => void {
  saveListeners.add(fn);
  return () => saveListeners.delete(fn);
}
export const getSaveStatus = () => saveStatus;

function setSaveStatus(s: SaveStatus) {
  if (s.ok && saveStatus.ok) return;
  saveStatus = s;
  for (const fn of saveListeners) fn(s);
}

const isQuotaError = (e: unknown) =>
  e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');

const pickMeta = (s: Meta): Meta => ({
  workspaces: s.workspaces,
  tags: s.tags,
  collections: s.collections,
  settings: s.settings,
  currentWorkspaceId: s.currentWorkspaceId,
  recent: s.recent,
});

/** Write whatever changed since the last save. Returns the pending write (for tests / unload). */
export function flushNow(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!persistReady) return lastFlush;
  const st = useStore.getState();
  const writes: [string, unknown][] = [];
  const dels: string[] = [];
  for (const [id, d] of Object.entries(st.docs)) if (saved.docs.get(id) !== d) writes.push([DOC_PREFIX + id, d]);
  for (const id of saved.docs.keys()) if (!st.docs[id]) dels.push(DOC_PREFIX + id);
  const meta = pickMeta(st);
  if (!saved.meta || META_FIELDS.some((k) => saved.meta![k] !== meta[k])) writes.push([META_KEY, meta]);
  if (historyLoaded) {
    for (const id of dirtyHistory) {
      const h = histories.get(id);
      if (h && (h.past.length || h.future.length) && st.docs[id]) {
        try {
          writes.push([HIST_PREFIX + id, encodeHistory(new Map([[id, h]]), 100, HISTORY_CHARS_PER_DOC)]);
        } catch {
          // never let history persistence break saving docs
        }
      } else dels.push(HIST_PREFIX + id);
    }
    dirtyHistory.clear();
  }
  for (const id of saved.docs.keys()) if (!st.docs[id]) dels.push(HIST_PREFIX + id);
  const legacy = legacyToDelete.length && historyLoaded ? legacyToDelete : [];
  if (legacy.length) {
    dels.push(...legacy);
    legacyToDelete = [];
  }
  // what this batch writes, so a failure can mark exactly it as unsaved again
  const writtenDocs = new Map<string, Doc>();
  for (const [id, d] of Object.entries(st.docs)) if (saved.docs.get(id) !== d) writtenDocs.set(id, d);
  const deletedDocs = [...saved.docs.keys()].filter((id) => !st.docs[id]);
  const historyIds = [...writes.map(([k]) => k), ...dels].filter((k) => k.startsWith(HIST_PREFIX)).map((k) => k.slice(HIST_PREFIX.length));
  const metaWritten = writes.some(([k]) => k === META_KEY);
  // assume success so overlapping saves don't write the same thing twice; undone below on failure
  saved.docs = new Map(Object.entries(st.docs));
  saved.meta = meta;
  if (!writes.length && !dels.length) return lastFlush;

  const batch = async () => {
    if (writes.length) await setMany(writes);
    if (dels.length) await delMany(dels);
  };
  const onFail = (error: unknown) => {
    // mark everything in the batch unsaved again, unless a newer save already took it over
    for (const [id, d] of writtenDocs) if (saved.docs.get(id) === d) saved.docs.set(id, null);
    for (const id of deletedDocs) if (!saved.docs.has(id)) saved.docs.set(id, null);
    if (metaWritten) saved.meta = null;
    for (const id of historyIds) dirtyHistory.add(id);
    legacyToDelete.push(...legacy);
    failures++;
    setSaveStatus({ ok: false, error, quota: isQuotaError(error) });
    console.error('Weave: could not save changes', error);
    // keep trying even if the user stops editing
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void flushNow();
    }, RETRY_MS[Math.min(failures - 1, RETRY_MS.length - 1)]);
  };
  const onSuccess = () => {
    failures = 0;
    // what is now really in storage (unlike `saved`, which also counts writes still in flight)
    for (const [id, d] of writtenDocs) committed.docs.set(id, d);
    for (const id of deletedDocs) committed.docs.delete(id);
    if (metaWritten) committed.meta = meta;
    clearJournalIfSaved();
    setSaveStatus({ ok: true });
  };
  // a failed batch never blocks the ones after it
  lastFlush = lastFlush.then(batch).then(onSuccess, onFail);
  return lastFlush;
}

/** Whether some changes have not reached storage yet (a write failed and is being retried). */
export function hasUnsavedChanges(): boolean {
  return !saveStatus.ok;
}

function scheduleSave() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushNow(), 250);
}

/* ---------- unload journal: changes not yet in IndexedDB, kept synchronously ---------- */
/*
 * An IndexedDB write started while the tab closes is not guaranteed to finish, so the last moments
 * of typing could be lost. localStorage writes are synchronous: when the tab is hidden or closed,
 * the changes that haven't reached IndexedDB yet are also written there, and the next start applies
 * them (then saves them properly and removes the journal).
 */
export const JOURNAL_KEY = 'weave-unsaved';
interface Journal {
  v: 1;
  at: number;
  docs: Doc[];
  deleted: string[];
  meta?: Meta;
}
/** what IndexedDB is known to hold (updated when a write completes) */
const committed: { docs: Map<string, Doc>; meta: Meta | null } = { docs: new Map(), meta: null };

function unsavedChanges(): Omit<Journal, 'v' | 'at'> | null {
  const st = useStore.getState();
  const docs = Object.values(st.docs).filter((d) => committed.docs.get(d.id) !== d);
  const deleted = [...committed.docs.keys()].filter((id) => !st.docs[id]);
  const meta = pickMeta(st);
  const metaDirty = !committed.meta || META_FIELDS.some((k) => committed.meta![k] !== meta[k]);
  if (!docs.length && !deleted.length && !metaDirty) return null;
  return { docs, deleted, meta: metaDirty ? meta : undefined };
}

/** Write the not-yet-saved changes to localStorage now (synchronous, so it survives the tab closing). */
export function writeJournal() {
  if (!persistReady) return; // a tab that never loaded, or handed its data to another tab, owns nothing
  try {
    const changes = unsavedChanges();
    if (changes) localStorage.setItem(JOURNAL_KEY, JSON.stringify({ v: 1, at: Date.now(), ...changes } satisfies Journal));
    else localStorage.removeItem(JOURNAL_KEY);
  } catch {
    // no localStorage, or the changes are too large for it (~5 MB): IndexedDB is still trying
  }
}

function clearJournalIfSaved() {
  try {
    if (localStorage.getItem(JOURNAL_KEY) !== null && !unsavedChanges()) localStorage.removeItem(JOURNAL_KEY);
  } catch {
    // ignore
  }
}

function readJournal(): Journal | null {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    const j = raw ? (JSON.parse(raw) as Journal) : null;
    return j?.v === 1 && Array.isArray(j.docs) && Array.isArray(j.deleted) ? j : null;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    void flushNow();
    writeJournal();
    // a write is failing: closing now would lose those changes, so let the browser ask first
    if (hasUnsavedChanges()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  // hidden (switching tabs or apps; on mobile often the last event before the page is killed) and
  // pagehide (unload, back/forward cache): start the IndexedDB write, and journal what isn't in yet
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    void flushNow();
    writeJournal();
  });
  window.addEventListener('pagehide', () => {
    void flushNow();
    writeJournal();
  });
}

/** Load docs and workspace data (migrating the old single-blob format). Called once at startup. */
export async function hydrate(): Promise<void> {
  try {
    const allKeys = (await idbKeys()).filter((k): k is string => typeof k === 'string');
    let meta = await idbGet<Meta>(META_KEY);
    let docs: Record<string, Doc> = {};
    let migrated = false;
    if (meta) {
      const docKeys = allKeys.filter((k) => k.startsWith(DOC_PREFIX));
      for (const d of await getMany<Doc>(docKeys)) if (d?.id) docs[d.id] = d;
    } else {
      const legacy = await idbGet<string>(LEGACY_STORE_KEY);
      if (legacy) {
        const state = JSON.parse(legacy).state ?? {};
        meta = pickMeta({ workspaces: {}, tags: {}, collections: {}, currentWorkspaceId: null, recent: [], ...state, settings: state.settings });
        docs = state.docs ?? {};
        migrated = true;
        legacyToDelete.push(LEGACY_STORE_KEY);
      }
    }
    // changes the last session journaled while closing, which may not have reached IndexedDB
    const fromIdb = docs;
    const journal = readJournal();
    if (journal) {
      docs = { ...docs };
      for (const d of journal.docs) if (d?.id) docs[d.id] = d;
      for (const id of journal.deleted) delete docs[id];
      if (journal.meta) meta = journal.meta;
    }
    const cur = useStore.getState();
    // `font` was a content-font setting in earlier versions; there is one font now
    const { font: _legacyFont, ...savedSettings } = (meta?.settings ?? {}) as Settings & { font?: unknown };
    void _legacyFont;
    useStore.setState({
      ...(meta ?? {}),
      settings: { ...cur.settings, ...savedSettings },
      docs,
      hydrated: true,
    });
    const st = useStore.getState();
    // what IndexedDB holds: a migrated store is written out in the new format on the first save, and
    // anything restored from the journal differs from it, so the first save writes that too
    committed.docs = migrated ? new Map() : new Map(Object.entries(fromIdb));
    committed.meta = migrated || !meta || journal?.meta ? null : pickMeta(st);
    saved.docs = new Map(committed.docs);
    saved.meta = committed.meta;
    // only now is it safe to write: a failed load must never let an empty store overwrite saved data
    persistReady = true;
  } catch (e) {
    console.error('Weave: could not load saved data', e);
    // persistReady stays false: nothing is written, and seeding is blocked (see seedIfEmpty)
    useStore.setState({ hydrated: true, loadError: (e as Error)?.message || String(e) || 'Unknown error' });
  }
}

/** Restore undo history saved by a previous session (call once, after hydrate). */
export async function loadHistory(): Promise<void> {
  try {
    const docs = useStore.getState().docs;
    const allKeys = (await idbKeys()).filter((k): k is string => typeof k === 'string');
    const histKeys = allKeys.filter((k) => k.startsWith(HIST_PREFIX));
    const restore = (json: string | undefined) => {
      if (!json) return;
      for (const [id, h] of decodeHistory(json, (d) => !!docs[d])) {
        // don't clobber steps recorded before loading finished
        if (!histories.get(id)?.past.length) histories.set(id, { ...h, last: 0, start: 0 });
      }
    };
    for (const json of await getMany<string>(histKeys)) restore(json);
    const legacy = allKeys.includes(LEGACY_HISTORY_KEY) ? await idbGet<string>(LEGACY_HISTORY_KEY) : undefined;
    if (legacy) {
      restore(legacy);
      for (const id of histories.keys()) dirtyHistory.add(id);
      legacyToDelete.push(LEGACY_HISTORY_KEY);
    }
  } finally {
    historyLoaded = true;
    scheduleSave();
    // attachment bytes that neither a doc nor undo history refers to can go
    void gcFiles(referencedFileIds()).catch(() => {});
  }
}

/** Ids of every attachment referenced by a doc or by undo history. */
export function referencedFileIds(onlyDocs?: Doc[]): Set<string> {
  const ids = new Set<string>();
  const scan = (d: Doc) => {
    for (const a of d.attachments ?? []) ids.add(a.id);
    for (const e of d.elements) {
      if (e.type === 'image' && e.file) ids.add(e.file.id);
      if (e.type === 'note')
        for (const b of e.blocks) {
          if (b.file) ids.add(b.file.id);
          for (const r of b.db?.rows ?? []) for (const a of r.attachments ?? []) ids.add(a.id);
        }
    }
  };
  if (onlyDocs) onlyDocs.forEach(scan);
  else {
    Object.values(useStore.getState().docs).forEach(scan);
    for (const h of histories.values()) {
      h.past.forEach((e) => scan(e.doc));
      h.future.forEach((e) => scan(e.doc));
    }
  }
  return ids;
}

/** Attachment bytes for a workspace export. */
export async function exportWorkspaceFiles(workspaceId: string): Promise<Record<string, ExportedFile>> {
  const docs = Object.values(useStore.getState().docs).filter((d) => d.workspaceId === workspaceId);
  return exportFiles([...referencedFileIds(docs)]);
}

/** Forget all undo history (memory and storage). */
export function clearHistory() {
  for (const id of histories.keys()) dirtyHistory.add(id);
  histories.clear();
  void flushNow();
}

const markHistory = (docId: string) => {
  dirtyHistory.add(docId);
  scheduleSave();
};

/* ---------- history (per doc, in memory) ---------- */

/** One undo step: the doc as it was before the step, and the transaction it belongs to. */
interface Entry {
  doc: Doc;
  /** steps sharing a transaction id are undone / redone together, across docs */
  txn?: string;
}
interface History {
  past: Entry[];
  future: Entry[];
  /** time of the latest tracked change */
  last: number;
  /** time the current undo step started */
  start: number;
}
/** edits closer together than this merge into one undo step… */
const MERGE_GAP_MS = 700;
/** …but a single step never spans more than this, so one undo can't erase a long burst of work */
const MAX_STEP_MS = 2000;
const histories = new Map<string, History>();
const hist = (id: string) => {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = { past: [], future: [], last: 0, start: 0 }));
  return h;
};
/** Force the next history-tracked change to start a new undo step. */
export function historyBoundary(docId: string) {
  hist(docId).last = 0;
}

/** docs in the middle of a pointer gesture: their edits stay one undo step, however long it takes */
const gestures = new Set<string>();
/** Start a gesture (canvas drag, resize, pen stroke…): everything until endGesture is one undo step. */
export function beginGesture(docId: string) {
  historyBoundary(docId);
  gestures.add(docId);
}
export function endGesture(docId: string) {
  if (gestures.delete(docId)) historyBoundary(docId);
}

/* ---------- transactions: one undo step across several docs ---------- */

interface Txn {
  id: string;
  /** the doc the user is looking at; gets a marker step so undo there reverts the whole action */
  origin?: string;
  touched: Set<string>;
}
let txn: Txn | null = null;
let lastTxn: { key: string; id: string; at: number; start: number } | null = null;
let activeDocId: string | null = null;
let undoNotice: string | null = null;

/** The doc currently open in the editor (cross-doc edits are recorded against it too). */
export function setActiveDoc(id: string | null) {
  activeDocId = id;
}

/** A message about the last undo / redo (e.g. part of it was skipped), consumed once. */
export function consumeUndoNotice(): string | null {
  const n = undoNotice;
  undoNotice = null;
  return n;
}

/**
 * Run `fn` so that every doc change it makes is one undo step, in every doc it touches, and in
 * the doc the user is viewing (`origin`, default: the active doc). Consecutive transactions with
 * the same `mergeKey` close together in time (e.g. typing) share one step.
 */
export function transaction<T>(fn: () => T, opts: { origin?: string; mergeKey?: string } = {}): T {
  if (txn) return fn();
  const now = Date.now();
  const reuse =
    !!opts.mergeKey && !!lastTxn && lastTxn.key === opts.mergeKey && now - lastTxn.at < MERGE_GAP_MS && now - lastTxn.start < MAX_STEP_MS;
  const id = reuse ? lastTxn!.id : uid();
  const t: Txn = { id, origin: opts.origin ?? activeDocId ?? undefined, touched: new Set() };
  txn = t;
  try {
    return fn();
  } finally {
    txn = null;
    const docs = useStore.getState().docs;
    if (t.origin && docs[t.origin] && t.touched.size && !t.touched.has(t.origin)) {
      // nothing changed in the doc being viewed, but undo there should still revert the action
      const h = hist(t.origin);
      if (h.past[h.past.length - 1]?.txn !== id) h.past.push({ doc: docs[t.origin], txn: id });
      h.future = [];
      markHistory(t.origin);
    }
    lastTxn = opts.mergeKey ? { key: opts.mergeKey, id, at: now, start: reuse ? lastTxn!.start : now } : null;
  }
}

function pushEntry(docId: string, h: History, e: Entry) {
  markHistory(docId);
  h.past.push(e);
  if (h.past.length > 200) h.past.shift();
}

/* ---------- factories ---------- */

const PALETTE = ['#6E56CF', '#0F9D8A', '#E5484D', '#F76B15', '#FFB224', '#3E63DD', '#D6409F', '#8E8C99'];
export const randomColor = () => PALETTE[Math.floor(Math.random() * PALETTE.length)];
/** avatar colors for people, assigned in turn */
const PEOPLE_COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#f76b15', '#8e4ec6', '#0f9d8a', '#d6409f', '#e2a400', '#6e56cf', '#12a594'];

export function newBlock(type: Block['type'] = 'paragraph', text = '', extra: Partial<Block> = {}): Block {
  return { id: uid(), type, text, ...extra };
}

export function newNote(blocks: Block[] = [newBlock()], at: Partial<NoteElement> = {}): NoteElement {
  return {
    id: uid(),
    type: 'note',
    x: 0,
    y: 0,
    w: 720,
    h: 120,
    background: 'var(--note-white)',
    inPage: true,
    blocks,
    ...at,
  };
}

export interface CreateDocOptions {
  workspaceId?: string;
  title?: string;
  mode?: DocMode;
  journal?: string;
  blocks?: Block[];
  elements?: SurfaceElement[];
  tags?: string[];
}

/* ---------- state ---------- */

export interface WeaveState {
  hydrated: boolean;
  /** set when saved data could not be loaded; nothing is seeded or saved while it is set */
  loadError?: string | null;
  workspaces: Record<string, Workspace>;
  docs: Record<string, Doc>;
  tags: Record<string, Tag>;
  collections: Record<string, Collection>;
  settings: Settings;
  currentWorkspaceId: string | null;
  recent: string[];

  createWorkspace(name: string): string;
  renameWorkspace(id: string, name: string): void;
  deleteWorkspace(id: string): void;
  setCurrentWorkspace(id: string): void;
  /** Add a person to a workspace (or return the existing one with that name). */
  addPerson(workspaceId: string, name: string): string;
  removePerson(workspaceId: string, personId: string): void;

  /** Add a property to every doc in a workspace; returns its id. */
  addDocProp(workspaceId: string, name: string, type: DocPropType): string;
  updateDocProp(workspaceId: string, propId: string, patch: Partial<Pick<DocPropDef, 'name'>>): void;
  /** Remove a property and its value from every doc in the workspace. */
  deleteDocProp(workspaceId: string, propId: string): void;
  setPropVisibility(workspaceId: string, propId: string, visibility: PropVisibility): void;

  createDoc(opts?: CreateDocOptions): string;
  updateDoc(id: string, recipe: (d: Doc) => void, opts?: { history?: boolean; touch?: boolean }): void;
  trashDoc(id: string): void;
  restoreDoc(id: string): void;
  deleteDoc(id: string): void;
  emptyTrash(workspaceId: string): void;
  /** Copy a doc. With `fromTemplate`, the copy is a new doc made from a template: same title, not a template itself. */
  duplicateDoc(id: string, opts?: { fromTemplate?: boolean }): string | null;
  visitDoc(id: string): void;
  undo(id: string): boolean;
  redo(id: string): boolean;

  createTag(workspaceId: string, name: string): string;
  updateTag(id: string, patch: Partial<Pick<Tag, 'name' | 'color'>>): void;
  deleteTag(id: string): void;

  createCollection(workspaceId: string, name: string): string;
  renameCollection(id: string, name: string): void;
  deleteCollection(id: string): void;
  toggleInCollection(id: string, docId: string): void;

  setSettings(patch: Partial<Settings>): void;
  importWorkspace(data: WorkspaceExport): string;
}

/**
 * Move one step back (`past`) or forward (`future`) in `id`'s history. A step that belongs to a
 * transaction moves every doc whose next step is part of the same transaction. Docs edited since
 * (whose next step is something else) are left alone, and a notice says so.
 */
function travel(id: string, dir: 'past' | 'future'): boolean {
  const top = hist(id)[dir].at(-1);
  if (!top) return false;
  const ids = top.txn ? [...histories.entries()].filter(([, h]) => h[dir].at(-1)?.txn === top.txn).map(([d]) => d) : [id];
  const skipped = top.txn
    ? [...histories.entries()].filter(([d, h]) => !ids.includes(d) && h[dir].some((e) => e.txn === top.txn)).map(([d]) => d)
    : [];
  const docs = useStore.getState().docs;
  const other = dir === 'past' ? 'future' : 'past';
  const restored: Record<string, Doc> = {};
  for (const d of ids) {
    const h = hist(d);
    const e = h[dir].pop()!;
    const cur = docs[d];
    if (!cur) continue;
    h[other].push({ doc: cur, txn: e.txn });
    markHistory(d);
    h.last = 0;
    // undo / redo restores content; how the doc is viewed and filed stays as it is now (these are
    // changed outside undo history, so restoring them would flip the mode, unstar it, or un-trash it)
    restored[d] = {
      ...e.doc,
      viewport: cur.viewport,
      mode: cur.mode,
      favorite: cur.favorite,
      fullWidth: cur.fullWidth,
      trashed: cur.trashed,
    };
  }
  useStore.setState((s) => ({ docs: { ...s.docs, ...restored } }));
  if (skipped.length) {
    const names = skipped.map((d) => `“${docs[d]?.title || 'Untitled'}”`).join(', ');
    undoNotice = `${dir === 'past' ? 'Undo' : 'Redo'} skipped ${names}: it was edited afterwards`;
  }
  return true;
}

export interface WorkspaceExport {
  format: 'weave-workspace';
  version: 1;
  workspace: Workspace;
  docs: Doc[];
  tags: Tag[];
  collections: Collection[];
  /** optional undo history of these docs (see historyCodec) */
  history?: string;
  /** optional attachment bytes, by attachment id */
  files?: Record<string, ExportedFile>;
}

/**
 * Give an imported doc (or a history snapshot of one) its new identity: doc / tag ids, doc
 * references in text, linked-doc blocks, row docs and relation targets / values. References to
 * docs that were not part of the export are dropped.
 */
function remapImportedDoc(
  d: Doc,
  ctx: { map: (old: string) => string; known: Set<string>; knownTags: Set<string>; workspaceId: string },
): Doc {
  const { map, known } = ctx;
  const json = JSON.stringify(d.elements).replace(/data-doc-id=\\"([^"\\]+)\\"/g, (_, id) => `data-doc-id=\\"${known.has(id) ? map(id) : id}\\"`);
  const elements = (JSON.parse(json) as SurfaceElement[]).filter((e) => e.type !== 'image' || !!e.file || !!safeUrl(e.src, 'image')).map((e) =>
    e.type === 'note'
      ? {
          ...e,
          blocks: e.blocks.map((b) => {
            let nb = b.docId ? { ...b, docId: known.has(b.docId) ? map(b.docId) : b.docId } : b;
            // imported content is untrusted: clean rich text, table cells and URLs before anything renders them
            // code and equations hold source text (not HTML), so they are left as they are
            if (nb.type !== 'code' && nb.type !== 'equation' && typeof nb.text === 'string') nb = { ...nb, text: sanitizeStoredHtml(nb.text) };
            if (nb.rows) nb = { ...nb, rows: nb.rows.map((row) => row.map((c) => (typeof c === 'string' ? sanitizeStoredHtml(c) : ''))) };
            if (nb.type === 'bookmark' || nb.type === 'embed') nb = { ...nb, url: safeUrl(nb.url, 'link') };
            if (nb.type === 'image') nb = { ...nb, src: safeUrl(nb.src, 'image') };
            if (nb.db) {
              // relations to docs hold doc ids (remapped); relations to databases hold row ids (kept)
              const relCols = new Set(nb.db.columns.filter((c) => c.type === 'relation' && !c.relation?.db).map((c) => c.id));
              nb = {
                ...nb,
                db: {
                  ...nb.db,
                  columns: nb.db.columns.map((c) =>
                    c.relation?.db
                      ? known.has(c.relation.db.docId)
                        ? { ...c, relation: { ...c.relation, db: { ...c.relation.db, docId: map(c.relation.db.docId) } } }
                        : { ...c, relation: undefined }
                      : c,
                  ),
                  rows: nb.db.rows.map((r) => ({
                    ...r,
                    docId: r.docId && known.has(r.docId) ? map(r.docId) : undefined,
                    cells: Object.fromEntries(
                      Object.entries(r.cells).map(([k, v]) => [k, relCols.has(k) && Array.isArray(v) ? v.filter((id) => known.has(id)).map(map) : v]),
                    ),
                  })),
                },
              };
            }
            return nb;
          }),
        }
      : e.type === 'image'
        ? { ...e, src: safeUrl(e.src, 'image') ?? '' }
        : e,
  );
  return { ...d, id: map(d.id), workspaceId: ctx.workspaceId, tags: d.tags.filter((t) => ctx.knownTags.has(t)).map(map), elements };
}

export const useStore = create<WeaveState>()(
    immer((set, get) => ({
      hydrated: false,
      loadError: null,
      workspaces: {},
      docs: {},
      tags: {},
      collections: {},
      settings: { theme: 'system', fullWidth: false, sidebarOpen: true },
      currentWorkspaceId: null,
      recent: [],

      createWorkspace(name) {
        const id = uid();
        set((s) => {
          s.workspaces[id] = { id, name: name || 'Untitled workspace', color: randomColor(), createdAt: Date.now() };
          s.currentWorkspaceId = id;
        });
        return id;
      },
      renameWorkspace(id, name) {
        set((s) => {
          if (s.workspaces[id]) s.workspaces[id].name = name;
        });
      },
      deleteWorkspace(id) {
        set((s) => {
          delete s.workspaces[id];
          for (const d of Object.values(s.docs)) if (d.workspaceId === id) delete s.docs[d.id];
          for (const t of Object.values(s.tags)) if (t.workspaceId === id) delete s.tags[t.id];
          for (const c of Object.values(s.collections)) if (c.workspaceId === id) delete s.collections[c.id];
          if (s.currentWorkspaceId === id) s.currentWorkspaceId = Object.keys(s.workspaces)[0] ?? null;
        });
      },
      addPerson(workspaceId, name) {
        const ws = get().workspaces[workspaceId];
        const clean = name.trim();
        const existing = ws?.people?.find((p) => p.name.toLowerCase() === clean.toLowerCase());
        if (existing || !ws || !clean) return existing?.id ?? '';
        const id = uid();
        const color = PEOPLE_COLORS[(ws.people?.length ?? 0) % PEOPLE_COLORS.length];
        set((s) => {
          const w = s.workspaces[workspaceId];
          w.people = [...(w.people ?? []), { id, name: clean, color }];
        });
        return id;
      },
      removePerson(workspaceId, personId) {
        set((s) => {
          const w = s.workspaces[workspaceId];
          if (w) w.people = (w.people ?? []).filter((p) => p.id !== personId);
        });
      },
      addDocProp(workspaceId, name, type) {
        const id = uid();
        set((s) => {
          const w = s.workspaces[workspaceId];
          if (w) w.docProps = [...(w.docProps ?? []), { id, name: name.trim() || 'Untitled', type }];
        });
        return id;
      },
      updateDocProp(workspaceId, propId, patch) {
        set((s) => {
          const p = s.workspaces[workspaceId]?.docProps?.find((x) => x.id === propId);
          if (p && patch.name !== undefined) p.name = patch.name.trim() || p.name;
        });
      },
      deleteDocProp(workspaceId, propId) {
        set((s) => {
          const w = s.workspaces[workspaceId];
          if (!w) return;
          w.docProps = (w.docProps ?? []).filter((p) => p.id !== propId);
          if (w.propVisibility) delete w.propVisibility[propId];
          for (const d of Object.values(s.docs)) if (d.workspaceId === workspaceId && d.props) delete d.props[propId];
        });
      },
      setPropVisibility(workspaceId, propId, visibility) {
        set((s) => {
          const w = s.workspaces[workspaceId];
          if (w) w.propVisibility = { ...w.propVisibility, [propId]: visibility };
        });
      },
      setCurrentWorkspace(id) {
        set((s) => {
          s.currentWorkspaceId = id;
        });
      },

      createDoc(opts = {}) {
        const id = uid();
        const workspaceId = opts.workspaceId ?? get().currentWorkspaceId!;
        const now = Date.now();
        set((s) => {
          s.docs[id] = {
            id,
            workspaceId,
            title: opts.title ?? (opts.journal ? formatDay(opts.journal) : ''),
            mode: opts.mode ?? 'page',
            createdAt: now,
            updatedAt: now,
            trashed: false,
            favorite: false,
            tags: opts.tags ?? [],
            journal: opts.journal,
            createdBy: get().settings.userName?.trim() || undefined,
            elements: opts.elements ?? [newNote(opts.blocks?.length ? opts.blocks : [newBlock()])],
          };
        });
        return id;
      },
      updateDoc(id, recipe, opts = {}) {
        const before = get().docs[id];
        if (!before) return;
        if (opts.history !== false) {
          // a tracked edit to a doc other than the one being viewed is recorded against both
          if (!txn && activeDocId && activeDocId !== id && get().docs[activeDocId]) {
            transaction(() => get().updateDoc(id, recipe, opts), { origin: activeDocId, mergeKey: `auto:${id}` });
            return;
          }
          const h = hist(id);
          const now = Date.now();
          const top = h.past[h.past.length - 1];
          if (txn) {
            txn.touched.add(id);
            // one entry per doc per transaction
            if (top?.txn !== txn.id) pushEntry(id, h, { doc: before, txn: txn.id });
          } else if (
            !top ||
            top.txn ||
            h.last === 0 || // a boundary was set
            (!gestures.has(id) && (now - h.last > MERGE_GAP_MS || now - h.start > MAX_STEP_MS))
          ) {
            pushEntry(id, h, { doc: before });
            h.start = now;
          }
          h.last = now;
          if (h.future.length) markHistory(id);
          h.future = [];
        }
        set((s) => {
          const d = s.docs[id];
          recipe(d);
          if (opts.touch !== false) d.updatedAt = Date.now();
        });
      },
      undo(id) {
        return travel(id, 'past');
      },
      redo(id) {
        return travel(id, 'future');
      },
      trashDoc(id) {
        set((s) => {
          if (s.docs[id]) s.docs[id].trashed = true;
        });
      },
      restoreDoc(id) {
        set((s) => {
          if (s.docs[id]) s.docs[id].trashed = false;
        });
      },
      deleteDoc(id) {
        set((s) => {
          delete s.docs[id];
          for (const c of Object.values(s.collections)) c.docIds = c.docIds.filter((d) => d !== id);
          s.recent = s.recent.filter((r) => r !== id);
        });
        if (histories.delete(id)) markHistory(id);
      },
      emptyTrash(workspaceId) {
        for (const d of Object.values(get().docs)) if (d.workspaceId === workspaceId && d.trashed) get().deleteDoc(d.id);
      },
      duplicateDoc(id, opts = {}) {
        const src = get().docs[id];
        if (!src) return null;
        const copy: Doc = JSON.parse(JSON.stringify(src));
        const nid = uid();
        const idMap = new Map<string, string>();
        copy.elements.forEach((e) => idMap.set(e.id, uid()));
        copy.elements = copy.elements.map((e) => {
          const ne = { ...e, id: idMap.get(e.id)! } as SurfaceElement;
          if (ne.type === 'note') ne.blocks = ne.blocks.map(copyBlock);
          if (ne.type === 'connector') {
            if (ne.source.id) ne.source = { ...ne.source, id: idMap.get(ne.source.id) };
            if (ne.target.id) ne.target = { ...ne.target, id: idMap.get(ne.target.id) };
          }
          return ne;
        });
        if (copy.pageOrder) copy.pageOrder = copy.pageOrder.map((nid) => idMap.get(nid) ?? nid);
        set((s) => {
          s.docs[nid] = {
            ...copy,
            id: nid,
            title: opts.fromTemplate ? src.title : `${src.title || 'Untitled'} (copy)`,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            createdBy: get().settings.userName?.trim() || undefined,
            trashed: false,
            favorite: false,
            journal: undefined,
            template: opts.fromTemplate ? undefined : copy.template,
          };
        });
        return nid;
      },
      visitDoc(id) {
        set((s) => {
          s.recent = [id, ...s.recent.filter((r) => r !== id)].slice(0, 12);
        });
      },

      createTag(workspaceId, name) {
        const id = uid();
        set((s) => {
          s.tags[id] = { id, workspaceId, name, color: randomColor() };
        });
        return id;
      },
      updateTag(id, patch) {
        set((s) => {
          if (s.tags[id]) Object.assign(s.tags[id], patch);
        });
      },
      deleteTag(id) {
        set((s) => {
          delete s.tags[id];
          for (const d of Object.values(s.docs)) d.tags = d.tags.filter((t) => t !== id);
        });
      },

      createCollection(workspaceId, name) {
        const id = uid();
        set((s) => {
          s.collections[id] = { id, workspaceId, name: name || 'Untitled collection', docIds: [] };
        });
        return id;
      },
      renameCollection(id, name) {
        set((s) => {
          if (s.collections[id]) s.collections[id].name = name;
        });
      },
      deleteCollection(id) {
        set((s) => {
          delete s.collections[id];
        });
      },
      toggleInCollection(id, docId) {
        set((s) => {
          const c = s.collections[id];
          if (!c) return;
          c.docIds = c.docIds.includes(docId) ? c.docIds.filter((d) => d !== docId) : [...c.docIds, docId];
        });
      },

      setSettings(patch) {
        set((s) => {
          Object.assign(s.settings, patch);
        });
      },
      importWorkspace(data) {
        if (data?.format !== 'weave-workspace') throw new Error('Not a Weave workspace export');
        const wid = uid();
        const idMap = new Map<string, string>();
        const map = (old: string) => {
          if (!idMap.has(old)) idMap.set(old, uid());
          return idMap.get(old)!;
        };
        const known = new Set(data.docs.map((x) => x.id));
        const knownTags = new Set(data.tags.map((t) => t.id));
        const remap = (d: Doc) => remapImportedDoc(d, { map, known, knownTags, workspaceId: wid });
        set((s) => {
          s.workspaces[wid] = { ...data.workspace, id: wid, name: data.workspace.name };
          for (const t of data.tags) s.tags[map(t.id)] = { ...t, id: map(t.id), workspaceId: wid };
          for (const d of data.docs) s.docs[map(d.id)] = remap(d);
          for (const c of data.collections)
            s.collections[map(c.id)] = { ...c, id: map(c.id), workspaceId: wid, docIds: c.docIds.filter((id) => known.has(id)).map(map) };
          s.currentWorkspaceId = wid;
        });
        if (data.history) {
          // snapshots get the same id remapping as the docs; transaction ids are made unique to this import
          const txnMap = new Map<string, string>();
          const txnOf = (t?: string) => {
            if (!t) return undefined;
            if (!txnMap.has(t)) txnMap.set(t, uid());
            return txnMap.get(t);
          };
          for (const [oldId, h] of decodeHistory(data.history, (id) => known.has(id))) {
            const id = map(oldId);
            const step = (e: { doc: Doc; txn?: string }): Entry => ({ doc: remap(e.doc), txn: txnOf(e.txn) });
            histories.set(id, { past: h.past.map(step), future: h.future.map(step), last: 0, start: 0 });
            markHistory(id);
          }
        }
        return wid;
      },
    })),
);

/** Flush pending changes, then stop this tab from ever writing again (another tab took ownership). */
export async function suspendPersistence() {
  await flushNow();
  // if that write failed, the tab taking over picks the changes up from the journal when it loads
  writeJournal();
  persistReady = false;
}

// save changes incrementally; hydration is started by TabGate once this tab owns the data lock
useStore.subscribe(scheduleSave);

// database relation / row-doc titles resolve through the store
const rowIndex: { docs: Record<string, Doc> | null; map: Map<string, { db: Database; row: DbRow }> } = { docs: null, map: new Map() };
setDocLookup({
  title: (id) => {
    const d = useStore.getState().docs[id];
    return d ? d.title : undefined;
  },
  database: (ref) => {
    const d = useStore.getState().docs[ref.docId];
    if (!d || d.trashed) return undefined;
    for (const e of d.elements) {
      if (e.type !== 'note') continue;
      const b = e.blocks.find((x) => x.id === ref.blockId);
      if (b?.db) return b.db;
    }
    return undefined;
  },
  rowOf: (docId) => {
    // index row docs once per store version
    const all = useStore.getState().docs;
    if (rowIndex.docs !== all) {
      rowIndex.docs = all;
      rowIndex.map = new Map();
      for (const d of Object.values(all)) {
        if (d.trashed) continue;
        for (const e of d.elements) {
          if (e.type !== 'note') continue;
          for (const b of e.blocks) for (const r of b.db?.rows ?? []) if (r.docId) rowIndex.map.set(r.docId, { db: b.db!, row: r });
        }
      }
    }
    return rowIndex.map.get(docId);
  },
  person: (id) => {
    for (const w of Object.values(useStore.getState().workspaces)) {
      const p = w.people?.find((x) => x.id === id);
      if (p) return p;
    }
    return undefined;
  },
  findPersonByName: (name) => {
    const s = useStore.getState();
    const t = name.trim().toLowerCase();
    return s.workspaces[s.currentWorkspaceId ?? '']?.people?.find((p) => p.name.toLowerCase() === t)?.id;
  },
  findDocByTitle: (title) => {
    const s = useStore.getState();
    const t = title.trim().toLowerCase();
    return Object.values(s.docs).find((d) => d.workspaceId === s.currentWorkspaceId && !d.trashed && d.title.trim().toLowerCase() === t)?.id;
  },
});

export function exportWorkspace(workspaceId: string, opts: { history?: boolean } = {}): WorkspaceExport {
  const s = useStore.getState();
  const docs = Object.values(s.docs).filter((d) => d.workspaceId === workspaceId);
  const out: WorkspaceExport = {
    format: 'weave-workspace',
    version: 1,
    workspace: s.workspaces[workspaceId],
    docs,
    tags: Object.values(s.tags).filter((t) => t.workspaceId === workspaceId),
    collections: Object.values(s.collections).filter((c) => c.workspaceId === workspaceId),
  };
  if (opts.history) {
    const ids = new Set(docs.map((d) => d.id));
    const mine = new Map([...histories].filter(([id, h]) => ids.has(id) && (h.past.length || h.future.length)));
    if (mine.size) out.history = encodeHistory(mine);
  }
  return out;
}

export function docTitle(id: string | undefined): string {
  if (!id) return 'Untitled';
  const d = useStore.getState().docs[id];
  return d ? d.title || 'Untitled' : 'Deleted doc';
}
