import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ArrowDownNarrowWide,
  ArrowLeftRight,
  ArrowUpNarrowWide,
  Calendar,
  CheckSquare,
  CircleDot,
  Columns3,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Filter,
  FunctionSquare,
  Hash,
  Link2,
  List,
  Maximize2,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Sigma,
  Upload,
  Table2,
  Tags,
  Trash2,
  Type,
  X,
  Users,
  Flag,
  UserPlus,
} from 'lucide-react';
import type { Block, Database, DbColumn, DbColumnType, DbFilter, DbRef, DbRow, DbValue, Doc, FilterOp, RollupFn } from '@weave/model/types';
import { blockOps } from '@weave/store/ops';
import { useStore, historyBoundary, transaction } from '@weave/store/store';
import { uid } from '@weave/core/id';
import {
  COLUMN_TYPES,
  COMPUTED,
  ROLLUP_FNS,
  OP_LABEL,
  addReverseLinks,
  appendRows,
  deleteColumn,
  renameColumn,
  isImportable,
  isReverse,
  linkReverse,
  newReverseColumn,
  relationIds,
  relationTarget,
  isPercentRollup,
  cellPeople,
  priorityColor,
  rowOfDoc,
  setRelationTarget,
  suggestMapping,
  type ColumnMapping,
  OPS_WITHOUT_VALUE,
  cellText,
  cellValue,
  changeColumnType,
  databaseGrid,
  editView,
  groupable,
  kanbanGroups,
  addLane,
  canAddLanes,
  laneId,
  moveLane,
  normalizeLaneKey,
  removeLane,
  resetLaneOrder,
  VALUE_LANE_TYPES,
  lanesWritable,
  laneValue,
  moveCard,
  newOption,
  opsFor,
  rowTitle,
  titleColumn,
  viewSettings,
  visibleColumns,
  visibleRows,
} from '@weave/core/database';
import { FUNCTIONS, checkFormula, FormulaError } from '@weave/core/formula';
import { toCsv, parseCsv } from '@weave/core/csv';
import { Avatar, AvatarStack, Confirm, MenuButton, MenuDivider, MenuItem, Modal, Popover, PriorityBadge, ProgressBar, ProgressRing, Sheet, download, safeFilename, pickFile, toast } from '../components/ui';
import type { BlockProps } from './Block';
import { AttachmentsSection, CommentsSection, RecordMeta } from './RecordExtras';

/**
 * Apply a change to a database. `history`: true (default) merges with nearby edits such as typing,
 * 'step' starts its own undo step (structural actions), false skips undo (view-only state).
 */
export type Mutate = ((fn: (db: Database) => void, history?: boolean | 'step') => void) & {
  /** the database block this mutator writes to */
  ref: DbRef;
};

/** Ask the user to confirm a consequential change (rendered outside popovers, which close on outside clicks). */
type Ask = (c: { title: string; message: React.ReactNode; confirmLabel: string; danger?: boolean; run: () => void }) => void;

export const TYPE_ICON: Record<DbColumnType, React.ComponentType<{ size?: number | string }>> = {
  title: Type,
  text: Type,
  number: Hash,
  select: CircleDot,
  multi: Tags,
  checkbox: CheckSquare,
  date: Calendar,
  formula: FunctionSquare,
  relation: Link2,
  rollup: Sigma,
  person: Users,
  priority: Flag,
};

const NO_PEOPLE: { id: string; name: string; color: string }[] = [];

/** The workspace a database lives in (people are workspace-wide). */
function useDbWorkspace(mutate: Mutate): string {
  return useStore((s) => s.docs[mutate.ref.docId]?.workspaceId ?? s.currentWorkspaceId ?? '');
}

const DEFAULT_WIDTH = 180;
const TITLE_WIDTH = 260;

/** Mutator for a database living in a specific block of a specific doc. */
export function dbMutator(docId: string, noteId: string, blockId: string): Mutate {
  const ops = blockOps(docId, noteId);
  const m = (fn: (db: Database) => void, history: boolean | 'step' = true) => {
    if (history === 'step') historyBoundary(docId);
    ops.mutate(
      blockId,
      (b: Block) => {
        if (b.db) fn(b.db);
      },
      history !== false,
    );
    if (history === 'step') historyBoundary(docId);
  };
  return Object.assign(m, { ref: { docId, blockId } });
}

const objIds = new WeakMap<object, number>();
let objSeq = 0;
const objId = (o: object | undefined) => {
  if (!o) return 0;
  let n = objIds.get(o);
  if (!n) objIds.set(o, (n = ++objSeq));
  return n;
};

function findDbBlock(docs: Record<string, Doc>, ref: DbRef): { noteId: string; db: Database } | undefined {
  const d = docs[ref.docId];
  if (!d || d.trashed) return undefined;
  for (const e of d.elements) {
    if (e.type !== 'note') continue;
    const b = e.blocks.find((x) => x.id === ref.blockId);
    if (b?.db) return { noteId: e.id, db: b.db };
  }
  return undefined;
}

/** Mutator for the database a ref points at (e.g. to add a row to a relation's target). */
export function refMutator(ref: DbRef): Mutate | null {
  const hit = findDbBlock(useStore.getState().docs, ref);
  return hit ? dbMutator(ref.docId, hit.noteId, ref.blockId) : null;
}

/** Names of the other side of a two-way relation, for messages. */
function pairInfo(col: DbColumn): { dbTitle: string; colName: string } | null {
  const r = col.relation;
  if (!r?.db || (!r.pair && !r.reverseOf)) return null;
  const other = relationTarget(col);
  const otherCol = other?.columns.find((c) => c.id === (r.pair ?? r.reverseOf));
  if (!other || !otherCol) return null;
  return { dbTitle: other.title || 'Untitled database', colName: otherCol.name };
}

/**
 * Undo the two-way link of a relation column before it is deleted, retyped or retargeted:
 * a source column's reverse column is deleted; a reverse column's source becomes one-way.
 */
function unpair(col: DbColumn) {
  const r = col.relation;
  if (!r?.db) return;
  const other = refMutator(r.db);
  if (!other) return;
  if (r.pair) {
    const pair = r.pair;
    other((d) => deleteColumn(d, pair), 'step');
  } else if (r.reverseOf) {
    const src = r.reverseOf;
    other((d) => {
      const c = d.columns.find((x) => x.id === src);
      if (c?.relation) c.relation = { ...c.relation, pair: undefined };
    }, 'step');
  }
}

/** Write a relation cell. The reverse side of a two-way relation writes into its source column. */
function setRelationIds(mutate: Mutate, row: DbRow, col: DbColumn, ids: string[]) {
  const rev = col.relation?.reverseOf;
  if (rev && col.relation?.db) {
    refMutator(col.relation.db)?.((d) => linkReverse(d, rev, row.id, ids));
    return;
  }
  setCell(mutate, row.id, col.id, ids);
}

/** All databases in the current workspace, for relation targets. */
export function useWorkspaceDatabases(): { ref: DbRef; label: string }[] {
  const docs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  return useMemo(() => {
    const out: { ref: DbRef; label: string }[] = [];
    for (const d of Object.values(docs)) {
      if (d.workspaceId !== wid || d.trashed) continue;
      for (const e of d.elements) {
        if (e.type !== 'note') continue;
        for (const b of e.blocks) if (b.db) out.push({ ref: { docId: d.id, blockId: b.id }, label: `${b.db.title || 'Untitled database'} · ${d.title || 'Untitled'}` });
      }
    }
    return out;
  }, [docs, wid]);
}

/**
 * Re-render when anything this database reads from elsewhere changes: titles of linked docs and
 * row docs, the databases relations point at, and databases of row docs used by rollups.
 */
function useReferencedData(db: Database | undefined) {
  const { ids, refs, docRollup } = useMemo(() => {
    if (!db) return { ids: [] as string[], refs: [] as DbRef[], docRollup: false };
    const docRel = db.columns.filter((c) => c.type === 'relation' && !c.relation?.db).map((c) => c.id);
    const out = new Set<string>();
    for (const r of db.rows) {
      if (r.docId) out.add(r.docId);
      for (const c of docRel) for (const id of (r.cells[c] as string[] | undefined) ?? []) out.add(id);
    }
    const refs = db.columns.map((c) => c.relation?.db).filter((x): x is DbRef => !!x);
    // rollups over doc links read properties of whichever databases those docs are rows of
    const docRollup = db.columns.some((c) => c.type === 'rollup' && docRel.includes(c.rollup?.relation ?? ''));
    return { ids: [...out], refs, docRollup };
  }, [db]);
  useStore((s) => {
    const titles = ids.map((id) => (s.docs[id] ? s.docs[id].title : '\u0000')).join('\u0001');
    // object identity changes whenever Immer produces a new version of that database
    const targets = refs.map((r) => objId(findDbBlock(s.docs, r)?.db)).join(',');
    return `${titles}|${targets}|${docRollup ? objId(s.docs) : 0}`;
  });
}

/** Open (creating if needed) the full doc behind a row. Returns the doc id. */
export function openRowDoc(mutate: Mutate, db: Database, row: DbRow): string {
  const s = useStore.getState();
  if (row.docId && s.docs[row.docId]) return row.docId;
  const id = s.createDoc({ title: rowTitle(db, row) });
  mutate((d) => {
    const r = d.rows.find((x) => x.id === row.id);
    if (r) r.docId = id;
  });
  return id;
}

export function DatabaseBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const db = block.db;
  const [query, setQuery] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);
  useReferencedData(db);
  const [appendGrid, setAppendGrid] = useState<{ name: string; grid: string[][] } | null>(null);
  if (!db) return null;
  const mutate = dbMutator(docId, noteId, block.id);
  const rows = visibleRows(db, query);
  const vs = viewSettings(db);
  const addRow = (cells: DbRow['cells'] = {}) => {
    const id = uid();
    mutate((d) => void d.rows.push({ id, cells }), 'step');
    return id;
  };
  const row = openRow ? db.rows.find((r) => r.id === openRow) : undefined;
  const activeFilters = vs.filters.filter((f) => db.columns.some((c) => c.id === f.col)).length;

  return (
    <div className="db-block" contentEditable={false}>
      <div className="db-head">
        <input
          className="db-title"
          placeholder="Untitled database"
          value={db.title}
          readOnly={readOnly}
          onChange={(e) => mutate((d) => void (d.title = e.target.value))}
        />
        <div className="db-tools">
          <div className="segmented">
            <button className={db.view === 'table' ? 'active' : ''} onClick={() => mutate((d) => void (d.view = 'table'), false)}>
              <Table2 size={14} /> Table
            </button>
            <button className={db.view === 'kanban' ? 'active' : ''} onClick={() => mutate((d) => void (d.view = 'kanban'), false)}>
              <Columns3 size={14} /> Kanban
            </button>
          </div>
          <MenuButton
            className={`btn sm${activeFilters ? ' active-filter' : ''}`}
            title="Filter rows in this view"
            button={
              <>
                <Filter size={14} /> Filter{activeFilters ? ` · ${activeFilters}` : ''}
              </>
            }
          >
            {() => <FilterPanel db={db} mutate={mutate} readOnly={readOnly} />}
          </MenuButton>
          <MenuButton className="btn sm" title="Show or hide properties in this view" button={<SlidersHorizontal size={14} />}>
            {() => <PropertiesPanel db={db} mutate={mutate} />}
          </MenuButton>
          <label className="db-search">
            <Search size={14} />
            <input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear search">
                <X size={12} />
              </button>
            )}
          </label>
          <MenuButton className="btn sm icon" align="end" title="More" button={<MoreHorizontal size={14} />}>
            {(close) => (
              <div className="menu">
                {!readOnly && (
                  <MenuItem
                    icon={Upload}
                    label="Append rows from CSV…"
                    onClick={async () => {
                      close();
                      const f = await pickFile('.csv,.tsv,.txt,text/csv,text/plain');
                      if (!f) return;
                      const grid = parseCsv(await f.text());
                      if (grid.length < 2) {
                        toast(`No rows found in “${f.name}”`);
                        return;
                      }
                      setAppendGrid({ name: f.name, grid });
                    }}
                  />
                )}
                <MenuItem
                  icon={Download}
                  label="Export CSV"
                  onClick={() => {
                    download(`${safeFilename(db.title || 'database')}.csv`, toCsv(databaseGrid(db)), 'text/csv');
                    close();
                  }}
                />
              </div>
            )}
          </MenuButton>
          {!readOnly && (
            <button className="btn btn-primary sm" onClick={() => setOpenRow(addRow())}>
              <Plus size={14} /> New
            </button>
          )}
        </div>
      </div>

      {db.view === 'table' ? (
        <TableView db={db} rows={rows} mutate={mutate} readOnly={readOnly} onOpen={setOpenRow} onAdd={() => addRow()} />
      ) : (
        <KanbanView db={db} rows={rows} mutate={mutate} readOnly={readOnly} onOpen={setOpenRow} onAdd={addRow} />
      )}

      {appendGrid && <AppendCsvDialog db={db} file={appendGrid} mutate={mutate} onClose={() => setAppendGrid(null)} />}
      {row && (
        <RowModal
          db={db}
          row={row}
          mutate={mutate}
          readOnly={readOnly}
          onClose={() => setOpenRow(null)}
          onDelete={() => {
            mutate((d) => void (d.rows = d.rows.filter((r) => r.id !== row.id)), 'step');
            setOpenRow(null);
          }}
        />
      )}
    </div>
  );
}

/* ---------- filter & properties panels ---------- */

function FilterValue({ col, f, onChange }: { col: DbColumn; f: DbFilter; onChange: (v: DbValue) => void }) {
  if (OPS_WITHOUT_VALUE.has(f.op)) return null;
  if (col.type === 'person') return <PersonFilterValue f={f} onChange={onChange} />;
  if (col.type === 'select' || col.type === 'multi') {
    return (
      <select className="select" value={typeof f.value === 'string' ? f.value : ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Filter value">
        <option value="">Choose…</option>
        {(col.options ?? []).map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      className="input sm"
      type={col.type === 'number' || col.type === 'priority' || f.op === 'gt' || f.op === 'lt' ? 'number' : col.type === 'date' ? 'date' : 'text'}
      placeholder="Value"
      value={f.value === undefined || f.value === null ? '' : String(f.value)}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      aria-label="Filter value"
    />
  );
}

function PersonFilterValue({ f, onChange }: { f: DbFilter; onChange: (v: DbValue) => void }) {
  const people = useStore((s) => s.workspaces[s.currentWorkspaceId ?? '']?.people ?? NO_PEOPLE);
  return (
    <select className="select" value={typeof f.value === 'string' ? f.value : ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Filter value">
      <option value="">Choose…</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function FilterPanel({ db, mutate, readOnly }: { db: Database; mutate: Mutate; readOnly?: boolean }) {
  const view = db.view;
  const { filters, filterMode } = viewSettings(db, view);
  const edit = (fn: (fs: DbFilter[]) => DbFilter[]) =>
    mutate((d) => editView(d, view, (v) => void (v.filters = fn(viewSettings(d, view).filters.map((x) => ({ ...x }))))));
  return (
    <div className="menu filter-panel">
      <div className="menu-title">Filters · {view} view</div>
      {filters.length > 1 && (
        <div className="filter-mode">
          Match
          <select
            className="select"
            value={filterMode}
            disabled={readOnly}
            onChange={(e) => mutate((d) => editView(d, view, (v) => void (v.filterMode = e.target.value as 'and' | 'or')))}
            aria-label="Match all or any"
          >
            <option value="and">all</option>
            <option value="or">any</option>
          </select>
          of these
        </div>
      )}
      {filters.map((f) => {
        const col = db.columns.find((c) => c.id === f.col);
        if (!col) return null;
        return (
          <div key={f.id} className="filter-row">
            <select
              className="select"
              value={f.col}
              disabled={readOnly}
              onChange={(e) => {
                const nc = db.columns.find((c) => c.id === e.target.value)!;
                edit((fs) => fs.map((x) => (x.id === f.id ? { id: x.id, col: nc.id, op: opsFor(nc.type)[0] } : x)));
              }}
              aria-label="Filter column"
            >
              {db.columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={f.op}
              disabled={readOnly}
              onChange={(e) => edit((fs) => fs.map((x) => (x.id === f.id ? { ...x, op: e.target.value as FilterOp } : x)))}
              aria-label="Filter condition"
            >
              {opsFor(col.type).map((op) => (
                <option key={op} value={op}>
                  {OP_LABEL[op]}
                </option>
              ))}
            </select>
            <FilterValue col={col} f={f} onChange={(v) => edit((fs) => fs.map((x) => (x.id === f.id ? { ...x, value: v } : x)))} />
            {!readOnly && (
              <button className="icon-btn sm" title="Remove filter" onClick={() => edit((fs) => fs.filter((x) => x.id !== f.id))}>
                <X size={13} />
              </button>
            )}
          </div>
        );
      })}
      {!filters.length && <div className="nav-empty">No filters yet.</div>}
      {!readOnly && (
        <MenuItem
          icon={Plus}
          label="Add filter"
          onClick={() => {
            const col = db.columns.find((c) => c.type !== 'title') ?? db.columns[0];
            edit((fs) => [...fs, { id: uid(), col: col.id, op: opsFor(col.type)[0] }]);
          }}
        />
      )}
      {filters.length > 0 && !readOnly && <MenuItem icon={Trash2} label="Clear filters" onClick={() => edit(() => [])} />}
    </div>
  );
}

function PropertiesPanel({ db, mutate }: { db: Database; mutate: Mutate }) {
  const view = db.view;
  const hidden = new Set(viewSettings(db, view).hidden);
  const set = (fn: (h: string[]) => string[]) =>
    mutate((d) => editView(d, view, (v) => void (v.hidden = fn(viewSettings(d, view).hidden.slice()))), false);
  return (
    <div className="menu" style={{ minWidth: 240 }}>
      <div className="menu-title">Properties · {view} view</div>
      {db.columns.map((c) => {
        const Icon = TYPE_ICON[c.type];
        const shown = c.type === 'title' || !hidden.has(c.id);
        return (
          <button
            key={c.id}
            className="menu-item"
            disabled={c.type === 'title'}
            onClick={() => set((h) => (shown ? [...h, c.id] : h.filter((x) => x !== c.id)))}
            aria-pressed={shown}
          >
            <Icon size={15} />
            <span className="menu-label">{c.name}</span>
            {shown ? <Eye size={15} /> : <EyeOff size={15} />}
          </button>
        );
      })}
      <MenuDivider />
      <MenuItem icon={Eye} label="Show all" onClick={() => set(() => [])} />
      <MenuItem icon={EyeOff} label="Hide all" onClick={() => set(() => db.columns.filter((c) => c.type !== 'title').map((c) => c.id))} />
    </div>
  );
}

/* ---------- table ---------- */

function TableView({
  db,
  rows,
  mutate,
  readOnly,
  onOpen,
  onAdd,
}: {
  db: Database;
  rows: DbRow[];
  mutate: Mutate;
  readOnly?: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const navigate = useNavigate();
  const [colMenu, setColMenu] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [confirm, setConfirm] = useState<Parameters<Ask>[0] | null>(null);
  const cols = visibleColumns(db, 'table');
  const { widths, sort } = viewSettings(db, 'table');
  const width = (c: DbColumn) => widths[c.id] ?? (c.type === 'title' ? TITLE_WIDTH : DEFAULT_WIDTH);

  const startResize = (e: React.PointerEvent, c: DbColumn) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, w: width(c) };
    const move = (ev: PointerEvent) => {
      const w = Math.max(80, Math.round(start.w + ev.clientX - start.x));
      mutate((d) => editView(d, 'table', (v) => void (v.widths = { ...(v.widths ?? {}), [c.id]: w })), false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const addColumn = () =>
    mutate((d) => {
      const n = d.columns.filter((c) => c.name.startsWith('Column')).length + 1;
      d.columns.push({ id: uid(), name: `Column ${n}`, type: 'text' });
    }, 'step');

  const total = cols.reduce((s, c) => s + width(c), 0) + (readOnly ? 0 : 44);
  return (
    <div className="db-table-wrap">
      <table className="db-table" style={{ width: total }}>
        <colgroup>
          {cols.map((c) => (
            <col key={c.id} style={{ width: width(c) }} />
          ))}
          {!readOnly && <col style={{ width: 44 }} />}
        </colgroup>
        <thead>
          <tr>
            {cols.map((c) => {
              const twoWay = !!(c.relation?.pair || c.relation?.reverseOf);
              const Icon = twoWay ? ArrowLeftRight : TYPE_ICON[c.type];
              return (
                <th key={c.id} data-col={c.name} title={twoWay ? 'Two-way relation' : undefined}>
                  <button className="db-th" disabled={readOnly} onClick={(e) => setColMenu({ id: c.id, rect: e.currentTarget.getBoundingClientRect() })}>
                    <Icon size={13} />
                    <span className="truncate">{c.name}</span>
                    {sort?.col === c.id && (sort.dir === 'asc' ? <ArrowUpNarrowWide size={12} /> : <ArrowDownNarrowWide size={12} />)}
                  </button>
                  {!readOnly && <span className="col-resizer" onPointerDown={(e) => startResize(e, c)} title="Drag to resize" />}
                </th>
              );
            })}
            {!readOnly && (
              <th className="col-add">
                <button className="icon-btn sm" title="Add column" onClick={addColumn}>
                  <Plus size={14} />
                </button>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {cols.map((c) => (
                <td key={c.id}>
                  <div className="db-cell">
                    <CellEditor db={db} col={c} row={r} mutate={mutate} readOnly={readOnly} />
                    {c.type === 'title' && <RecordMeta attachments={r.attachments} comments={r.comments} />}
                    {c.type === 'title' && (
                      <span className="row-tools">
                        <button
                          className={`icon-btn sm${r.docId ? ' has-doc' : ''}`}
                          title={r.docId ? 'Open doc' : 'Open as doc'}
                          onClick={() => navigate(`/doc/${openRowDoc(mutate, db, r)}`)}
                        >
                          {r.docId ? <FileText size={12} /> : <FilePlus2 size={12} />}
                        </button>
                        <button className="icon-btn sm" title="Open record" onClick={() => onOpen(r.id)}>
                          <Maximize2 size={12} />
                        </button>
                        {!readOnly && (
                          <button
                            className="icon-btn sm danger"
                            title="Delete row"
                            onClick={() => mutate((d) => void (d.rows = d.rows.filter((x) => x.id !== r.id)), 'step')}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </td>
              ))}
              {!readOnly && <td />}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="db-empty">{db.rows.length ? 'No rows match the search or filters' : 'No rows yet'}</div>}
      {!readOnly && (
        <button className="db-add-row" onClick={onAdd}>
          <Plus size={14} /> New row
        </button>
      )}
      {colMenu && (
        <ColumnMenu
          db={db}
          colId={colMenu.id}
          anchor={colMenu.rect}
          mutate={mutate}
          onClose={() => setColMenu(null)}
          ask={(c) => {
            setColMenu(null);
            setConfirm(c);
          }}
        />
      )}
      {confirm && (
        <Confirm
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          onConfirm={confirm.run}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

function FormulaEditor({ db, col, mutate }: { db: Database; col: DbColumn; mutate: Mutate }) {
  const [src, setSrc] = useState(col.formula ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  let syntaxError: string | null = null;
  try {
    if (src.trim()) checkFormula(src);
  } catch (e) {
    syntaxError = e instanceof FormulaError ? e.message : String(e);
  }
  const sample = db.rows[0];
  const preview = sample && !syntaxError ? cellValue(db, sample, { ...col, formula: src }) : null;
  const previewText =
    preview && preview.value !== null && preview.value !== ''
      ? Array.isArray(preview.value)
        ? preview.value.join(', ')
        : String(preview.value)
      : '(empty)';
  const insert = (text: string) => {
    const t = ref.current;
    const start = t?.selectionStart ?? src.length;
    const end = t?.selectionEnd ?? src.length;
    setSrc(src.slice(0, start) + text + src.slice(end));
    requestAnimationFrame(() => {
      t?.focus();
      t?.setSelectionRange(start + text.length, start + text.length);
    });
  };
  return (
    <div className="formula-editor">
      <div className="menu-title">Formula</div>
      <textarea
        ref={ref}
        className="input formula-input"
        rows={3}
        spellCheck={false}
        placeholder='e.g. prop("Points") * 2'
        value={src}
        onChange={(e) => setSrc(e.target.value)}
        aria-label="Formula"
      />
      <div className={`formula-status${syntaxError || preview?.error ? ' error' : ''}`}>
        {syntaxError ? `⚠ ${syntaxError}` : preview?.error ? `⚠ ${preview.error}` : sample ? `First row → ${previewText}` : 'Add a row to preview'}
      </div>
      <div className="formula-chips">
        {db.columns
          .filter((c) => c.id !== col.id)
          .map((c) => (
            <button key={c.id} className="chip" onClick={() => insert(`prop("${c.name}")`)}>
              {c.name}
            </button>
          ))}
      </div>
      <details className="formula-help">
        <summary>Functions &amp; operators</summary>
        <div>
          <code>+ - * / %</code> <code>== != &gt; &lt; &gt;= &lt;=</code> <code>and or not</code> <code>if(cond, a, b)</code>
        </div>
        {Object.values(FUNCTIONS).map((f) => (
          <div key={f.sig}>
            <code>{f.sig}</code>
          </div>
        ))}
      </details>
      <button
        className="btn btn-primary sm"
        disabled={!!syntaxError}
        onClick={() => mutate((d) => void (d.columns.find((c) => c.id === col.id)!.formula = src))}
      >
        Save formula
      </button>
    </div>
  );
}

function ColumnMenu({ db, colId, anchor, mutate, onClose, ask }: { db: Database; colId: string; anchor: DOMRect; mutate: Mutate; onClose: () => void; ask: Ask }) {
  const col = db.columns.find((c) => c.id === colId);
  const [name, setName] = useState(col?.name ?? '');
  if (!col) return null;
  const rename = () => {
    const v = name.trim();
    // formulas that use prop("old name") are rewritten to the new name
    if (v && v !== col.name) mutate((d) => renameColumn(d, colId, v));
  };
  const sort = viewSettings(db, 'table').sort;
  const setSort = (s: { col: string; dir: 'asc' | 'desc' } | undefined) => mutate((d) => editView(d, 'table', (v) => void (v.sort = s)));
  return (
    <Popover anchor={anchor} onClose={() => (rename(), onClose())} className={`menu${COMPUTED.has(col.type) || col.type === 'relation' ? ' wide' : ''}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          rename();
          onClose();
        }}
        style={{ padding: 4 }}
      >
        <input className="input sm" autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Column name" />
      </form>
      {col.type === 'formula' && <FormulaEditor db={db} col={col} mutate={mutate} />}
      {col.type === 'relation' && <RelationTargetPicker db={db} col={col} mutate={mutate} ask={ask} />}
      {col.type === 'rollup' && <RollupEditor db={db} col={col} mutate={mutate} />}
      {col.type !== 'title' && (
        <>
          <div className="menu-title">Type</div>
          {COLUMN_TYPES.map((t) => (
            <MenuItem
              key={t.type}
              icon={TYPE_ICON[t.type]}
              label={t.label}
              checked={col.type === t.type}
              onClick={() => {
                if (t.type === col.type) return;
                const info = pairInfo(col);
                const apply = () =>
                  transaction(() => {
                    unpair(col);
                    mutate((d) => changeColumnType(d, colId, t.type), 'step');
                  });
                if (!info) return apply();
                ask({
                  title: 'Make this relation one-way?',
                  message: col.relation?.pair
                    ? `Changing “${col.name}” to ${t.label} removes its two-way link: the column “${info.colName}” in “${info.dbTitle}” will be deleted.`
                    : `“${col.name}” mirrors “${info.colName}” in “${info.dbTitle}”. Changing it to ${t.label} keeps the current values here, and “${info.colName}” stays as a one-way relation.`,
                  confirmLabel: `Change to ${t.label}`,
                  run: apply,
                });
              }}
            />
          ))}
        </>
      )}
      <MenuDivider />
      <MenuItem icon={ArrowUpNarrowWide} label="Sort ascending" checked={sort?.col === colId && sort.dir === 'asc'} onClick={() => (setSort({ col: colId, dir: 'asc' }), onClose())} />
      <MenuItem icon={ArrowDownNarrowWide} label="Sort descending" checked={sort?.col === colId && sort.dir === 'desc'} onClick={() => (setSort({ col: colId, dir: 'desc' }), onClose())} />
      {sort && <MenuItem icon={X} label="Clear sort" onClick={() => (setSort(undefined), onClose())} />}
      {col.type !== 'title' && (
        <>
          <MenuItem
            icon={EyeOff}
            label="Hide in this view"
            onClick={() => {
              mutate((d) => editView(d, 'table', (v) => void (v.hidden = [...(v.hidden ?? []), colId])), false);
              onClose();
            }}
          />
          <MenuDivider />
          <MenuItem
            icon={Trash2}
            danger
            label="Delete column"
            onClick={() => {
              const info = pairInfo(col);
              const apply = () =>
                transaction(() => {
                  unpair(col);
                  mutate((d) => deleteColumn(d, colId), 'step');
                });
              if (!info) {
                apply();
                onClose();
                return;
              }
              ask({
                title: `Delete “${col.name}”?`,
                message: col.relation?.pair
                  ? `This is a two-way relation. The paired column “${info.colName}” in “${info.dbTitle}” will be deleted too.`
                  : `This column mirrors “${info.colName}” in “${info.dbTitle}”. Those links are kept there, and “${info.colName}” becomes a one-way relation.`,
                confirmLabel: 'Delete column',
                danger: true,
                run: apply,
              });
            }}
          />
        </>
      )}
    </Popover>
  );
}

/* ---------- cells ---------- */

function setCell(mutate: Mutate, rowId: string, colId: string, v: DbValue) {
  mutate((d) => {
    const r = d.rows.find((x) => x.id === rowId);
    if (r) r.cells[colId] = v;
  });
}

/** Edit a row title; a row with its own doc keeps the doc title in sync. */
function setTitle(mutate: Mutate, db: Database, row: DbRow, v: string) {
  // the row and its doc change together; consecutive keystrokes form one undo step in both docs
  transaction(
    () => {
      setCell(mutate, row.id, titleColumn(db).id, v);
      if (row.docId && useStore.getState().docs[row.docId]) {
        useStore.getState().updateDoc(row.docId, (d) => void (d.title = v));
      }
    },
    { mergeKey: `title:${row.id}` },
  );
}

export function CellEditor({
  db,
  col,
  row,
  mutate,
  readOnly,
  variant,
}: {
  db: Database;
  col: DbColumn;
  row: DbRow;
  mutate: Mutate;
  readOnly?: boolean;
  /** 'bar': percentages as a progress bar (record sheet) instead of a ring */
  variant?: 'bar';
}) {
  const v = row.cells[col.id];
  if (isPercentRollup(col)) {
    const r = cellValue(db, row, col);
    if (!r.error && typeof r.value === 'number') {
      return variant === 'bar' ? (
        <span className="db-progress">
          <ProgressBar value={r.value} />
        </span>
      ) : (
        <span className="db-formula db-progress-ring" title={`${r.value}%`}>
          <ProgressRing value={r.value} />
          {r.value}%
        </span>
      );
    }
  }
  switch (col.type) {
    case 'title':
      return (
        <input
          className="db-input title"
          value={rowTitle(db, row)}
          placeholder="Untitled"
          readOnly={readOnly}
          onChange={(e) => setTitle(mutate, db, row, e.target.value)}
          aria-label={col.name}
        />
      );
    case 'checkbox':
      return (
        <input
          type="checkbox"
          className="db-check"
          checked={!!v}
          disabled={readOnly}
          onChange={(e) => setCell(mutate, row.id, col.id, e.target.checked)}
          aria-label={col.name}
        />
      );
    case 'number':
      return (
        <input
          className="db-input num"
          type="number"
          value={typeof v === 'number' ? v : ''}
          readOnly={readOnly}
          onChange={(e) => setCell(mutate, row.id, col.id, e.target.value === '' ? null : Number(e.target.value))}
          aria-label={col.name}
        />
      );
    case 'date':
      return (
        <input
          className="db-input"
          type="date"
          required /* lets CSS fade the dd/mm/yyyy placeholder of empty cells via :invalid */
          value={typeof v === 'string' ? v : ''}
          readOnly={readOnly}
          onChange={(e) => setCell(mutate, row.id, col.id, e.target.value || null)}
          aria-label={col.name}
        />
      );
    case 'select':
    case 'multi':
      return <SelectCell col={col} row={row} mutate={mutate} readOnly={readOnly} />;
    case 'relation':
      return <RelationCell col={col} row={row} mutate={mutate} readOnly={readOnly} />;
    case 'person':
      return <PersonCell col={col} row={row} mutate={mutate} readOnly={readOnly} wide={variant === 'bar'} />;
    case 'priority':
      return <PriorityCell col={col} row={row} mutate={mutate} readOnly={readOnly} />;
    case 'formula':
    case 'rollup': {
      const r = cellValue(db, row, col);
      const text = r.error ? '' : cellText(db, row, col);
      return (
        <span className={`db-formula${r.error ? ' error' : ''}${typeof r.value === 'number' ? ' num' : ''}`} title={r.error ?? text}>
          {r.error ? '#ERROR' : text}
        </span>
      );
    }
    default:
      return (
        <input
          className="db-input"
          value={typeof v === 'string' ? v : ''}
          readOnly={readOnly}
          onChange={(e) => setCell(mutate, row.id, col.id, e.target.value)}
          aria-label={col.name}
        />
      );
  }
}

export function OptionChip({ name, color, onRemove }: { name: string; color: string; onRemove?: () => void }) {
  return (
    <span className="tag-chip" style={{ ['--tag' as string]: color }}>
      {name}
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${name}`}
        >
          <X size={11} />
        </button>
      )}
    </span>
  );
}

function PersonPicker({ col, row, mutate, anchor, onClose }: { col: DbColumn; row: DbRow; mutate: Mutate; anchor: DOMRect; onClose: () => void }) {
  const [q, setQ] = useState('');
  const wid = useDbWorkspace(mutate);
  const everyone = useStore((s) => s.workspaces[wid]?.people ?? NO_PEOPLE);
  const v = row.cells[col.id];
  const selected: string[] = Array.isArray(v) ? v : [];
  const toggle = (id: string) => setCell(mutate, row.id, col.id, selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const query = q.trim().toLowerCase();
  const list = everyone.filter((p) => p.name.toLowerCase().includes(query));
  const exact = everyone.some((p) => p.name.toLowerCase() === query);
  const add = () => {
    const id = useStore.getState().addPerson(wid, q.trim());
    if (id && !selected.includes(id)) setCell(mutate, row.id, col.id, [...selected, id]);
    setQ('');
  };
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu picker">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (list.length === 1 || (list[0] && exact)) toggle(list[0].id);
          else if (q.trim() && !exact) add();
        }}
      >
        <input className="input sm" autoFocus placeholder="Assign someone, or type a new name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find person" />
      </form>
      <div className="picker-list">
        {list.map((p) => (
          <MenuItem
            key={p.id}
            label={
              <span className="ws-row">
                <Avatar name={p.name} color={p.color} size={20} /> {p.name}
              </span>
            }
            checked={selected.includes(p.id)}
            onClick={() => toggle(p.id)}
          />
        ))}
        {q.trim() && !exact && <MenuItem icon={UserPlus} label={`Add “${q.trim()}”`} onClick={add} />}
        {!everyone.length && !q.trim() && <div className="nav-empty">Type a name to add the first person</div>}
      </div>
    </Popover>
  );
}

function PersonCell({ col, row, mutate, readOnly, wide }: { col: DbColumn; row: DbRow; mutate: Mutate; readOnly?: boolean; wide?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  useStore((s) => s.workspaces); // re-render when people change
  const people = cellPeople(row.cells[col.id]);
  const open = (e: React.MouseEvent<HTMLElement>) => !readOnly && setAnchor(e.currentTarget.getBoundingClientRect());
  return (
    <>
      {wide ? (
        <div className="db-person wide">
          {people.map((p) => (
            <span key={p.id} className="person-chip">
              <Avatar name={p.name} color={p.color} size={24} /> {p.name}
            </span>
          ))}
          {!readOnly && (
            <button className="btn sm assign-btn" onClick={open} aria-label={col.name}>
              <UserPlus size={14} /> {people.length ? 'Edit' : 'Assign'}
            </button>
          )}
        </div>
      ) : (
        <button className="db-person" disabled={readOnly} onClick={open} aria-label={col.name}>
          {people.length ? (
            <>
              <AvatarStack people={people} />
              {people.length === 1 && <span className="truncate">{people[0].name}</span>}
            </>
          ) : (
            <span className="db-placeholder">Empty</span>
          )}
        </button>
      )}
      {anchor && <PersonPicker col={col} row={row} mutate={mutate} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

function PriorityCell({ col, row, mutate, readOnly }: { col: DbColumn; row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const v = row.cells[col.id];
  const n = typeof v === 'number' ? v : null;
  const set = (x: number | null) => {
    setCell(mutate, row.id, col.id, x);
    setAnchor(null);
  };
  return (
    <>
      <button className="db-priority" disabled={readOnly} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())} aria-label={col.name}>
        {n !== null ? <PriorityBadge value={n} color={priorityColor(n)} /> : <span className="db-placeholder">Empty</span>}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} className="menu">
          <div className="menu-title">Priority</div>
          <div className="priority-grid">
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((x) => (
              <button key={x} className={x === n ? 'active' : ''} onClick={() => set(x)} aria-label={`Priority ${x}`}>
                <PriorityBadge value={x} color={priorityColor(x)} />
              </button>
            ))}
          </div>
          {n !== null && <MenuItem icon={X} label="Clear" onClick={() => set(null)} />}
        </Popover>
      )}
    </>
  );
}

function SelectCell({ col, row, mutate, readOnly }: { col: DbColumn; row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [q, setQ] = useState('');
  const v = row.cells[col.id];
  const selected: string[] = col.type === 'multi' ? (Array.isArray(v) ? v : []) : typeof v === 'string' && v ? [v] : [];
  const opts = col.options ?? [];
  const toggle = (id: string) => {
    if (col.type === 'multi') setCell(mutate, row.id, col.id, selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else {
      setCell(mutate, row.id, col.id, selected.includes(id) ? null : id);
      setAnchor(null);
    }
  };
  const create = (name: string) => {
    const opt = newOption(name, opts.length);
    mutate((d) => {
      const c = d.columns.find((x) => x.id === col.id)!;
      c.options = [...(c.options ?? []), opt];
      const r = d.rows.find((x) => x.id === row.id);
      if (!r) return;
      r.cells[col.id] = col.type === 'multi' ? [...selected, opt.id] : opt.id;
    });
    setQ('');
    if (col.type === 'select') setAnchor(null);
  };
  const matches = opts.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = opts.some((o) => o.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <>
      <button className="db-select" disabled={readOnly} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())} aria-label={col.name}>
        {selected.map((id) => {
          const o = opts.find((x) => x.id === id);
          return o ? <OptionChip key={id} name={o.name} color={o.color} /> : null;
        })}
        {!selected.length && <span className="db-placeholder">Empty</span>}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => (setAnchor(null), setQ(''))} className="menu picker">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = q.trim();
              if (!name) return;
              const hit = opts.find((o) => o.name.toLowerCase() === name.toLowerCase());
              if (hit) toggle(hit.id);
              else create(name);
            }}
          >
            <input className="input sm" autoFocus placeholder="Search or create an option" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="picker-list">
            {matches.map((o) => (
              <div key={o.id} className="option-row">
                <MenuItem label={<OptionChip name={o.name} color={o.color} />} checked={selected.includes(o.id)} onClick={() => toggle(o.id)} />
                <button
                  className="icon-btn sm danger"
                  title="Delete option"
                  onClick={() =>
                    mutate((d) => {
                      const c = d.columns.find((x) => x.id === col.id)!;
                      c.options = (c.options ?? []).filter((x) => x.id !== o.id);
                      for (const r of d.rows) {
                        const cv = r.cells[col.id];
                        if (cv === o.id) r.cells[col.id] = null;
                        else if (Array.isArray(cv)) r.cells[col.id] = cv.filter((x) => x !== o.id);
                      }
                    })
                  }
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {q.trim() && !exact && <MenuItem icon={Plus} label={`Create “${q.trim()}”`} onClick={() => create(q.trim())} />}
            {!opts.length && !q.trim() && <div className="nav-empty">Type to create an option</div>}
          </div>
        </Popover>
      )}
    </>
  );
}

function RelationPicker({ col, row, mutate, onClose, anchor }: { col: DbColumn; row: DbRow; mutate: Mutate; onClose: () => void; anchor: DOMRect }) {
  const [q, setQ] = useState('');
  const allDocs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  const selected = relationIds(row, col);
  const toggle = (id: string) => setRelationIds(mutate, row, col, selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const query = q.trim().toLowerCase();
  const ref = col.relation?.db;
  const target = ref ? findDbBlock(allDocs, ref)?.db : undefined;
  const items: { id: string; label: string }[] = ref
    ? (target?.rows ?? [])
        .map((r) => ({ id: r.id, label: rowTitle(target!, r) || 'Untitled' }))
        .filter((x) => x.label.toLowerCase().includes(query))
        .slice(0, 50)
    : Object.values(allDocs)
        .filter((d) => d.workspaceId === wid && !d.trashed && (d.title || 'Untitled').toLowerCase().includes(query))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 30)
        .map((d) => ({ id: d.id, label: d.title || 'Untitled' }));
  const create = () => transaction(() => {
    const name = q.trim();
    if (ref) {
      const tm = refMutator(ref);
      if (!tm || !target) return;
      const id = uid();
      const titleId = titleColumn(target).id;
      const rev = col.relation?.reverseOf;
      // on the reverse side the new row links back through its own source column
      tm((d) => void d.rows.push({ id, cells: rev ? { [titleId]: name, [rev]: [row.id] } : { [titleId]: name } }));
      if (!rev) setCell(mutate, row.id, col.id, [...selected, id]);
    } else {
      const id = useStore.getState().createDoc({ title: name });
      setCell(mutate, row.id, col.id, [...selected, id]);
    }
    setQ('');
  });
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu picker">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (items[0]) toggle(items[0].id);
          else if (q.trim()) create();
        }}
      >
        <input className="input sm" autoFocus placeholder={ref ? `Link ${target?.title || 'rows'}` : 'Link a doc'} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div className="picker-list">
        {ref && !target && <div className="nav-empty">The linked database no longer exists.</div>}
        {items.map((it) => (
          <MenuItem key={it.id} icon={ref ? List : FileText} label={it.label} checked={selected.includes(it.id)} onClick={() => toggle(it.id)} />
        ))}
        {q.trim() && (!ref || target) && <MenuItem icon={FilePlus2} label={ref ? `New row “${q.trim()}”` : `New doc “${q.trim()}”`} onClick={create} />}
      </div>
    </Popover>
  );
}

function RelationCell({ col, row, mutate, readOnly }: { col: DbColumn; row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const ids = relationIds(row, col);
  const ref = col.relation?.db;
  let chips: { id: string; label: string; go: () => void }[];
  if (ref) {
    const target = relationTarget(col);
    chips = ids
      .map((id) => target?.rows.find((r) => r.id === id))
      .filter((r): r is DbRow => !!r)
      .map((r) => ({
        id: r.id,
        label: rowTitle(target!, r) || 'Untitled',
        // a linked row opens its own doc when it has one, otherwise the doc holding its database
        go: () => navigate(`/doc/${r.docId && useStore.getState().docs[r.docId] ? r.docId : ref.docId}`),
      }));
  } else {
    const docs = useStore.getState().docs;
    chips = ids.filter((id) => docs[id]).map((id) => ({ id, label: docs[id].title || 'Untitled', go: () => navigate(`/doc/${id}`) }));
  }
  return (
    <div className="db-relation">
      {chips.map((c) => (
        <button key={c.id} className={`relation-chip${ref ? ' row' : ''}`} title={ref ? 'Linked row' : 'Open doc'} onClick={c.go}>
          {ref ? <List size={12} /> : <FileText size={12} />}
          <span className="truncate">{c.label}</span>
        </button>
      ))}
      {!readOnly && (
        <button
          className="icon-btn sm relation-add"
          title={ref ? 'Link rows' : 'Link docs'}
          aria-label={col.name}
          onClick={(e) => setAnchor((e.currentTarget.parentElement as HTMLElement).getBoundingClientRect())}
        >
          <Plus size={12} />
        </button>
      )}
      {anchor && <RelationPicker col={col} row={row} mutate={mutate} anchor={anchor} onClose={() => setAnchor(null)} />}
    </div>
  );
}

function RelationTargetPicker({ db, col, mutate, ask }: { db: Database; col: DbColumn; mutate: Mutate; ask: Ask }) {
  const dbs = useWorkspaceDatabases();
  const cur = col.relation?.db;
  const value = cur ? `${cur.docId}|${cur.blockId}` : '';
  const info = pairInfo(col);
  const reverse = isReverse(col);
  const links = db.rows.reduce((n, r) => n + relationIds(r, col).length, 0);

  const retarget = (next: string) => {
    const [docId, blockId] = next.split('|');
    const ref = next ? { docId, blockId } : undefined;
    const label = next ? `rows of ${dbs.find((x) => `${x.ref.docId}|${x.ref.blockId}` === next)?.label ?? 'another database'}` : 'docs';
    const apply = () =>
      transaction(() => {
        unpair(col);
        mutate((d) => setRelationTarget(d, col.id, ref), 'step');
      });
    if (!links && !info) return apply();
    const parts: string[] = [];
    if (links) parts.push(`${links} link${links === 1 ? '' : 's'} in this column will be removed`);
    if (info) parts.push(`the paired column “${info.colName}” in “${info.dbTitle}” will be deleted`);
    ask({
      title: `Link “${col.name}” to ${label}?`,
      message: `${parts.join(', and ')}. You can undo this.`.replace(/^./, (c) => c.toUpperCase()),
      confirmLabel: 'Change target',
      danger: true,
      run: apply,
    });
  };

  const makeTwoWay = () => {
    const target = relationTarget(col);
    if (!cur || !target) return;
    const tm = refMutator(cur);
    if (!tm) return;
    const rev = newReverseColumn(db, mutate.ref, col.id, target);
    transaction(() => {
      tm((d) => void d.columns.push(rev), 'step');
      mutate((d) => {
        const c = d.columns.find((x) => x.id === col.id);
        if (c?.relation) c.relation = { ...c.relation, pair: rev.id };
      }, 'step');
    });
    toast(`Added “${rev.name}” to ${target.title || 'the linked database'}`);
  };

  const makeOneWay = () => {
    if (!info) return;
    ask({
      title: 'Make this relation one-way?',
      message: reverse
        ? `This removes “${col.name}” from this database. “${info.colName}” in “${info.dbTitle}” keeps all of its links.`
        : `This deletes “${info.colName}” from “${info.dbTitle}”. The links in “${col.name}” are kept.`,
      confirmLabel: 'Make one-way',
      run: () =>
        transaction(() => {
          unpair(col);
          if (reverse) mutate((d) => deleteColumn(d, col.id), 'step');
          else
            mutate((d) => {
              const c = d.columns.find((x) => x.id === col.id);
              if (c?.relation) c.relation = { ...c.relation, pair: undefined };
            }, 'step');
        }),
    });
  };

  return (
    <div className="formula-editor">
      <div className="config-row">
        <span className="config-label">Links to</span>
        <select className="select" aria-label="Relation target" value={value} disabled={reverse} onChange={(e) => retarget(e.target.value)}>
          <option value="">Docs in this workspace</option>
          {dbs.map((x) => (
            <option key={`${x.ref.docId}|${x.ref.blockId}`} value={`${x.ref.docId}|${x.ref.blockId}`}>
              Rows of {x.label}
            </option>
          ))}
          {cur && !dbs.some((x) => x.ref.blockId === cur.blockId) && <option value={value}>(missing database)</option>}
        </select>
      </div>
      {cur && (
        <div className="two-way">
          {info ? (
            <>
              <span className="two-way-info">
                <ArrowLeftRight size={13} />
                {reverse ? (
                  <span>
                    Two-way with <b>{info.colName}</b> in {info.dbTitle}
                  </span>
                ) : (
                  <span>
                    Shown as <b>{info.colName}</b> in {info.dbTitle}
                  </span>
                )}
              </span>
              <button className="btn sm" onClick={makeOneWay}>
                Make one-way
              </button>
            </>
          ) : (
            <button className="btn sm" onClick={makeTwoWay} disabled={!relationTarget(col)}>
              <ArrowLeftRight size={13} /> Make two-way
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function RollupEditor({ db, col, mutate }: { db: Database; col: DbColumn; mutate: Mutate }) {
  useStore((s) => objId(s.docs)); // property lists depend on other databases
  const rc = col.rollup ?? { relation: '', prop: '__title', fn: 'show_original' as RollupFn };
  const relations = db.columns.filter((c) => c.type === 'relation');
  const rel = relations.find((c) => c.id === rc.relation);
  const set = (patch: Partial<typeof rc>) => mutate((d) => void (d.columns.find((c) => c.id === col.id)!.rollup = { ...rc, ...patch }));

  let props: { value: string; label: string }[] = [{ value: '__title', label: 'Title' }];
  if (rel?.relation?.db) {
    const target = relationTarget(rel);
    props = [
      { value: '__title', label: target ? titleColumn(target).name : 'Title' },
      ...(target?.columns ?? []).filter((c) => c.type !== 'title' && !(target === db && c.id === col.id)).map((c) => ({ value: c.id, label: c.name })),
    ];
  } else if (rel) {
    // relations to docs: properties of linked docs that are database rows, by name
    const names = new Set<string>();
    for (const r of db.rows)
      for (const id of (r.cells[rel.id] as string[] | undefined) ?? [])
        rowOfDoc(id)?.db.columns.forEach((c) => c.type !== 'title' && names.add(c.name));
    if (rc.prop !== '__title') names.add(rc.prop);
    props = [{ value: '__title', label: 'Title' }, ...[...names].map((n) => ({ value: n, label: n }))];
  }
  const sample = db.rows[0];
  const preview = sample ? cellValue(db, sample, col) : null;
  const groups = [...new Set(ROLLUP_FNS.map((f) => f.group))];
  return (
    <div className="formula-editor">
      <div className="menu-title">Rollup</div>
      {!relations.length && <div className="formula-status error">Add a Relation column first.</div>}
      <div className="config-row">
        <span className="config-label">Relation</span>
        <select className="select" aria-label="Rollup relation" value={rc.relation} onChange={(e) => set({ relation: e.target.value, prop: '__title' })}>
          <option value="">Choose…</option>
          {relations.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="config-row">
        <span className="config-label">Property</span>
        <select className="select" aria-label="Rollup property" value={rc.prop} disabled={!rel} onChange={(e) => set({ prop: e.target.value })}>
          {props.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div className="config-row">
        <span className="config-label">Calculate</span>
        <select className="select" aria-label="Rollup calculation" value={rc.fn} onChange={(e) => set({ fn: e.target.value as RollupFn })}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {ROLLUP_FNS.filter((f) => f.group === g).map((f) => (
                <option key={f.fn} value={f.fn}>
                  {f.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {sample && (
        <div className={`formula-status${preview?.error ? ' error' : ''}`}>
          {preview?.error ? `⚠ ${preview.error}` : `First row → ${cellText(db, sample, col) || '(empty)'}`}
        </div>
      )}
    </div>
  );
}

/* ---------- append CSV rows ---------- */

function AppendCsvDialog({ db, file, mutate, onClose }: { db: Database; file: { name: string; grid: string[][] }; mutate: Mutate; onClose: () => void }) {
  const [head, ...body] = file.grid;
  const [mapping, setMapping] = useState<ColumnMapping[]>(() => suggestMapping(db, head));
  const [skipDup, setSkipDup] = useState(true);
  const targets = db.columns.filter(isImportable);
  const mapsTitle = mapping.some((m) => db.columns.find((c) => c.id === m)?.type === 'title');
  return (
    <Modal title="Append rows from CSV" onClose={onClose} width={620}>
      <p className="muted" style={{ marginTop: 0 }}>
        {body.length} row{body.length === 1 ? '' : 's'} in <b>{file.name}</b> will be added to <b>{db.title || 'Untitled database'}</b>. Choose where each column goes.
      </p>
      <div className="append-map">
        <div className="append-row head">
          <span>CSV column</span>
          <span>Example</span>
          <span>Goes into</span>
        </div>
        {head.map((h, i) => (
          <div className="append-row" key={i}>
            <span className="truncate" title={h}>
              {h || <i className="muted">(no header)</i>}
            </span>
            <span className="truncate muted" title={body.find((r) => r[i]?.trim())?.[i]}>
              {body.find((r) => r[i]?.trim())?.[i] ?? ''}
            </span>
            <select
              className="select"
              aria-label={`Target for ${h || `column ${i + 1}`}`}
              value={mapping[i]}
              onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? e.target.value : x)))}
            >
              {targets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {isReverse(c) ? ' (two-way)' : ''}
                </option>
              ))}
              <option value="__new">+ New column “{h || `Column ${i + 1}`}”</option>
              <option value="__skip">Skip</option>
            </select>
          </div>
        ))}
      </div>
      <label className="check-row">
        <input type="checkbox" checked={skipDup} disabled={!mapsTitle} onChange={(e) => setSkipDup(e.target.checked)} />
        Skip rows whose title already exists
      </label>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            let res: ReturnType<typeof appendRows> = { added: 0, skipped: 0, newColumns: 0, reverse: [] };
            transaction(() => {
              // people named in person columns join the workspace first, so the rows can be assigned to them
              const wid = useStore.getState().docs[mutate.ref.docId]?.workspaceId;
              mapping.forEach((m, i) => {
                if (!wid || db.columns.find((c) => c.id === m)?.type !== 'person') return;
                for (const line of body) for (const name of (line[i] ?? '').split(/[,;] ?/)) if (name.trim()) useStore.getState().addPerson(wid, name);
              });
              mutate((d) => void (res = appendRows(d, file.grid, mapping, { skipDuplicates: skipDup && mapsTitle, selfRef: mutate.ref })), 'step');
              // mirrored columns: write the links into the other database's source column
              for (const rv of res.reverse) refMutator(rv.ref)?.((d) => addReverseLinks(d, rv.reverseOf, rv.links), 'step');
            });
            const parts = [`Added ${res.added} row${res.added === 1 ? '' : 's'}`];
            if (res.skipped) parts.push(`skipped ${res.skipped} duplicate${res.skipped === 1 ? '' : 's'}`);
            if (res.newColumns) parts.push(`${res.newColumns} new column${res.newColumns === 1 ? '' : 's'}`);
            toast(parts.join(', '));
            onClose();
          }}
        >
          Append {body.length} row{body.length === 1 ? '' : 's'}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- kanban ---------- */

function KanbanView({
  db,
  rows,
  mutate,
  readOnly,
  onOpen,
  onAdd,
}: {
  db: Database;
  rows: DbRow[];
  mutate: Mutate;
  readOnly?: boolean;
  onOpen: (id: string) => void;
  onAdd: (cells?: DbRow['cells']) => string;
}) {
  const [over, setOver] = useState<string | null>(null);
  /** lane being dragged over by another lane, and which side the drop goes */
  const [laneDrop, setLaneDrop] = useState<{ id: string; after: boolean } | null>(null);
  const groupCols = db.columns.filter(groupable);
  const groups = kanbanGroups(db, rows);
  const titleCol = titleColumn(db);

  if (!groups) {
    return (
      <div className="db-empty">
        Kanban groups cards into lanes by one of the database's columns.{' '}
        {groupCols.length ? (
          <button className="link" onClick={() => mutate((d) => void (d.groupBy = groupCols[0].id))}>
            Group by {groupCols[0].name}
          </button>
        ) : (
          !readOnly && (
            <button
              className="link"
              onClick={() =>
                mutate((d) => {
                  const id = uid();
                  d.columns.push({ id, name: 'Status', type: 'select', options: [newOption('Todo', 0), newOption('In progress', 1), newOption('Done', 3)] });
                  d.groupBy = id;
                })
              }
            >
              Add a Status column
            </button>
          )
        )}
      </div>
    );
  }

  const groupCol = db.columns.find((c) => c.id === db.groupBy)!;
  const shown = visibleColumns(db, 'kanban').filter((c) => c.id !== titleCol.id && c.id !== groupCol.id);
  const drop = (e: React.DragEvent, key: string | null, beforeRowId: string | null) => {
    const raw = e.dataTransfer.getData('weave/db-row');
    setOver(null);
    if (!raw) return;
    e.preventDefault();
    e.stopPropagation();
    const { rowId, from } = JSON.parse(raw) as { rowId: string; from: string | null };
    mutate((d) => moveCard(d, rowId, key, beforeRowId, from));
  };
  const optionLanes = groupCol.type === 'select' || groupCol.type === 'multi';
  const valueLanes = VALUE_LANE_TYPES.has(groupCol.type);
  const relationLanes = groupCol.type === 'relation' && canAddLanes(groupCol);
  const canAddGroup = optionLanes || valueLanes;
  const customOrder = !!viewSettings(db, 'kanban').laneOrder[groupCol.id]?.length;
  const keyOf = (id: string) => (id === '__none' ? null : id);
  const dropLane = (e: React.DragEvent, target: string | null) => {
    const dragged = e.dataTransfer.getData('weave/db-lane');
    const side = laneDrop;
    setLaneDrop(null);
    if (!dragged) return false;
    e.preventDefault();
    e.stopPropagation();
    mutate((d) => moveLane(d, groupCol.id, keyOf(dragged), target, side?.after ?? false), 'step');
    return true;
  };
  /** add a lane; returns an error message, or null when added */
  const addGroup = (raw: string): string | null => {
    if (optionLanes) {
      const name = raw.trim();
      if (!name) return 'Enter a name';
      if ((groupCol.options ?? []).some((o) => o.name.toLowerCase() === name.toLowerCase())) return `“${name}” already exists`;
      mutate((d) => {
        const c = d.columns.find((x) => x.id === d.groupBy)!;
        c.options = [...(c.options ?? []), newOption(name, c.options?.length ?? 0)];
      }, 'step');
      return null;
    }
    // validate before touching the doc, so a rejected lane leaves no undo step behind
    if (!raw.trim()) return groupCol.type === 'date' ? 'Pick a date' : 'Enter a value';
    const key = normalizeLaneKey(groupCol, raw);
    if (key === null) return groupCol.type === 'number' ? 'Enter a number' : 'Enter a valid value';
    // check every row, not just the ones visible through filters / search
    if ((kanbanGroups(db, db.rows) ?? []).some((g) => g.key === key)) return 'That lane already exists';
    mutate((d) => void addLane(d, groupCol.id, raw), 'step');
    return null;
  };
  const writable = lanesWritable(groupCol);
  /** cells that put a new card in a lane (none when the grouping column is computed) */
  const laneCells = (key: string | null): DbRow['cells'] => {
    const v = laneValue(groupCol, key);
    return v === undefined ? {} : { [groupCol.id]: v };
  };
  const typeLabel = (c: DbColumn) =>
    c.relation?.reverseOf ? 'two-way relation' : (COLUMN_TYPES.find((t) => t.type === c.type)?.label ?? c.type).toLowerCase();
  const hint =
    groupCol.type === 'multi' || (groupCol.type === 'relation' && writable)
      ? 'cards with several values appear in each lane'
      : !writable
        ? `lanes follow the computed value, so cards can only be reordered within a lane`
        : '';

  return (
    <>
      <div className="kanban-groupby">
        Group by
        <select className="select" value={db.groupBy} disabled={readOnly} onChange={(e) => mutate((d) => void (d.groupBy = e.target.value))} aria-label="Group by">
          {groupCols.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({typeLabel(c)})
            </option>
          ))}
        </select>
        {hint && <span className="muted">· {hint}</span>}
        {customOrder && !readOnly && (
          <button className="link reset-order" onClick={() => mutate((d) => resetLaneOrder(d, groupCol.id), 'step')}>
            Reset order
          </button>
        )}
      </div>
      <div className="kanban">
        {groups.map((g) => {
          const gk = g.key ?? '__none';
          // hide an empty "no value" lane once every card has a value
          if (g.key === null && !g.rows.length && db.rows.length) return null;
          return (
            <div
              key={gk}
              data-lane={gk}
              className={`kanban-col${over === gk ? ' over' : ''}${laneDrop?.id === gk ? (laneDrop.after ? ' lane-drop-after' : ' lane-drop-before') : ''}`}
              onDragOver={(e) => {
                if (readOnly) return;
                if (e.dataTransfer.types.includes('weave/db-lane')) {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientX > r.left + r.width / 2;
                  if (laneDrop?.id !== gk || laneDrop.after !== after) setLaneDrop({ id: gk, after });
                  return;
                }
                if (!e.dataTransfer.types.includes('weave/db-row')) return;
                e.preventDefault();
                setOver(gk);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setOver(null);
                if (laneDrop?.id === gk) setLaneDrop(null);
              }}
              onDrop={(e) => {
                if (dropLane(e, g.key)) return;
                drop(e, g.key, null);
              }}
            >
              <div
                className={`kanban-col-head${readOnly ? '' : ' draggable'}`}
                draggable={!readOnly}
                title={readOnly ? undefined : 'Drag to reorder lanes'}
                onDragStart={(e) => {
                  e.dataTransfer.setData('weave/db-lane', laneId(g.key));
                  e.dataTransfer.effectAllowed = 'move';
                  const col = e.currentTarget.parentElement;
                  if (col) e.dataTransfer.setDragImage(col, 20, 16);
                }}
                onDragEnd={() => setLaneDrop(null)}
              >
                {g.key && groupCol.type === 'person' ? (
                  <span className="lane-label person">
                    <Avatar name={g.name} color={g.color} size={20} />
                    {g.name}
                  </span>
                ) : g.key && groupCol.type === 'priority' ? (
                  <span className="lane-label priority">
                    <PriorityBadge value={Number(g.key)} color={g.color} /> Priority
                  </span>
                ) : g.key && (groupCol.type === 'select' || groupCol.type === 'multi') ? (
                  <OptionChip name={g.name} color={g.color} />
                ) : g.key && groupCol.type === 'relation' ? (
                  <span className="lane-label">
                    {groupCol.relation?.db ? <List size={13} /> : <FileText size={13} />}
                    {g.name}
                  </span>
                ) : g.key && groupCol.type !== 'checkbox' ? (
                  <span className="lane-label">{g.name}</span>
                ) : (
                  <span className="muted">{g.name}</span>
                )}
                <span className="count">{g.rows.length}</span>
                {!readOnly && g.custom && !g.rows.length && g.key !== null && (
                  <button
                    className="icon-btn sm"
                    title="Remove empty lane"
                    aria-label={`Remove lane ${g.name}`}
                    onClick={() => mutate((d) => removeLane(d, groupCol.id, g.key!), 'step')}
                  >
                    <X size={13} />
                  </button>
                )}
                {!readOnly && writable && (
                  <button className="icon-btn sm" title="Add card" onClick={() => onOpen(onAdd(laneCells(g.key)))}>
                    <Plus size={14} />
                  </button>
                )}
              </div>
              {g.rows.map((r) => {
                const title = rowTitle(db, r);
                return (
                  <div
                    key={r.id}
                    className="kanban-card"
                    draggable={!readOnly}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('weave/db-row', JSON.stringify({ rowId: r.id, from: g.key }));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (readOnly || !e.dataTransfer.types.includes('weave/db-row')) return;
                      e.preventDefault();
                    }}
                    onDrop={(e) => drop(e, g.key, r.id)}
                    onClick={() => onOpen(r.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onOpen(r.id)}
                  >
                    {(() => {
                      // top row: priority badges and labels; then the title; then other properties;
                      // footer: assignees on the left, progress rings on the right
                      const top = shown.filter((c) => c.type === 'priority' || c.type === 'multi' || c.type === 'select');
                      const people = shown.filter((c) => c.type === 'person').flatMap((c) => cellPeople(r.cells[c.id]));
                      const uniquePeople = people.filter((p, i) => people.findIndex((x) => x.id === p.id) === i);
                      const rings = shown.filter(isPercentRollup);
                      const rest = shown.filter((c) => !top.includes(c) && !rings.includes(c) && c.type !== 'person');
                      const topItems = top.flatMap((c) => {
                        const val = r.cells[c.id];
                        if (c.type === 'priority') return typeof val === 'number' ? [<PriorityBadge key={c.id} value={val} color={priorityColor(val)} />] : [];
                        const ids = c.type === 'multi' ? (Array.isArray(val) ? val : []) : typeof val === 'string' ? [val] : [];
                        return ids.flatMap((id) => {
                          const o = c.options?.find((x) => x.id === id);
                          return o ? [<OptionChip key={`${c.id}:${id}`} name={o.name} color={o.color} />] : [];
                        });
                      });
                      const ringItems = rings.flatMap((c) => {
                        const text = cellText(db, r, c);
                        return text ? [<span key={c.id} className="card-progress" title={c.name}><ProgressRing value={parseFloat(text) || 0} />{text}</span>] : [];
                      });
                      return (
                        <>
                          {topItems.length > 0 && <div className="card-top">{topItems}</div>}
                          <div className={`card-title${title ? '' : ' muted'}`}>
                            {r.docId && <FileText size={13} className="card-doc" />}
                            {title || 'Untitled'}
                          </div>
                          {rest.map((c) => {
                            const text = cellText(db, r, c);
                            if (!text) return null;
                            const Icon = TYPE_ICON[c.type];
                            return (
                              <div key={c.id} className="card-prop" title={c.name}>
                                <Icon size={12} />
                                <span className="truncate">{text}</span>
                              </div>
                            );
                          })}
                          {(uniquePeople.length > 0 || ringItems.length > 0 || r.attachments?.length || r.comments?.length) ? (
                            <div className="card-footer">
                              <span className="row-gap">
                                {uniquePeople.length > 0 && <AvatarStack people={uniquePeople} size={24} />}
                                <RecordMeta attachments={r.attachments} comments={r.comments} />
                              </span>
                              {ringItems}
                            </div>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                );
              })}
              {!readOnly && writable && (
                <button className="kanban-new" onClick={() => onOpen(onAdd(laneCells(g.key)))}>
                  <Plus size={13} /> New
                </button>
              )}
            </div>
          );
        })}
        {!readOnly && canAddGroup && (
          <AddGroup key={groupCol.id} kind={optionLanes ? 'text' : (groupCol.type as 'text' | 'number' | 'date')} label={optionLanes ? 'Group name' : groupCol.name} onAdd={addGroup} />
        )}
        {!readOnly && relationLanes && (
          <RelationLaneAdder
            col={groupCol}
            existing={new Set((kanbanGroups(db, db.rows) ?? []).map((g) => g.key ?? ''))}
            onAdd={(id) => mutate((d) => void addLane(d, groupCol.id, id), 'step')}
          />
        )}
      </div>
    </>
  );
}

/** "Add group" for relation groupings: pick (or create) the doc / row the lane is for. */
function RelationLaneAdder({ col, existing, onAdd }: { col: DbColumn; existing: Set<string>; onAdd: (id: string) => void }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [q, setQ] = useState('');
  const allDocs = useStore((s) => s.docs);
  const wid = useStore((s) => s.currentWorkspaceId);
  const ref = col.relation?.db;
  const target = ref ? findDbBlock(allDocs, ref)?.db : undefined;
  const query = q.trim().toLowerCase();
  const candidates: { id: string; label: string }[] = ref
    ? (target?.rows ?? []).map((r) => ({ id: r.id, label: rowTitle(target!, r) || 'Untitled' }))
    : Object.values(allDocs)
        .filter((d) => d.workspaceId === wid && !d.trashed)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((d) => ({ id: d.id, label: d.title || 'Untitled' }));
  const list = candidates.filter((c) => !existing.has(c.id) && c.label.toLowerCase().includes(query)).slice(0, 40);
  const close = () => {
    setAnchor(null);
    setQ('');
  };
  const create = () => {
    const name = q.trim();
    if (!name) return;
    transaction(() => {
      if (ref) {
        const tm = refMutator(ref);
        if (!tm || !target) return;
        const id = uid();
        tm((d) => void d.rows.push({ id, cells: { [titleColumn(target).id]: name } }), 'step');
        onAdd(id);
      } else onAdd(useStore.getState().createDoc({ title: name }));
    });
    close();
  };
  return (
    <>
      <button className="kanban-add-group" onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
        <Plus size={14} /> Add group
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} className="menu picker">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (list[0]) {
                onAdd(list[0].id);
                close();
              } else create();
            }}
          >
            <input
              className="input sm"
              autoFocus
              aria-label="New lane"
              placeholder={ref ? `Lane for a row of ${target?.title || 'the linked database'}` : 'Lane for a doc'}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
          <div className="picker-list">
            {list.map((c) => (
              <MenuItem
                key={c.id}
                icon={ref ? List : FileText}
                label={c.label}
                onClick={() => {
                  onAdd(c.id);
                  close();
                }}
              />
            ))}
            {!list.length && !q.trim() && <div className="nav-empty">Every {ref ? 'row' : 'doc'} already has a lane</div>}
            {q.trim() && (!ref || target) && <MenuItem icon={FilePlus2} label={ref ? `New row “${q.trim()}”` : `New doc “${q.trim()}”`} onClick={create} />}
          </div>
        </Popover>
      )}
    </>
  );
}

function AddGroup({ kind, label, onAdd }: { kind: 'text' | 'number' | 'date'; label: string; onAdd: (raw: string) => string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setEditing(false);
    setValue('');
    setError(null);
  };
  if (!editing)
    return (
      <button className="kanban-add-group" onClick={() => setEditing(true)}>
        <Plus size={14} /> Add group
      </button>
    );
  return (
    <form
      className="kanban-add-group form"
      onSubmit={(e) => {
        e.preventDefault();
        const err = onAdd(value);
        if (err) setError(err);
        else close();
      }}
      onKeyDown={(e) => e.key === 'Escape' && close()}
    >
      <div className="add-group-row">
        <input
          className="input sm"
          autoFocus
          type={kind}
          step={kind === 'number' ? 'any' : undefined}
          placeholder={kind === 'date' ? undefined : label}
          aria-label={`New lane: ${label}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
        <button className="btn sm btn-primary" type="submit">
          Add
        </button>
        <button className="icon-btn sm" type="button" title="Cancel" onClick={close}>
          <X size={13} />
        </button>
      </div>
      {error && <div className="add-group-error">{error}</div>}
    </form>
  );
}

/* ---------- record detail ---------- */

/** Editable list of a row's properties (the record dialog, and the row's own doc). */
export function RowProperties({ db, row, mutate, readOnly }: { db: Database; row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  const titleCol = titleColumn(db);
  return (
    <div className="row-props">
      {db.columns
        .filter((c) => c.id !== titleCol.id)
        .map((c) => {
          const Icon = TYPE_ICON[c.type];
          return (
            <div key={c.id} className="prop">
              <span className="prop-name">
                <Icon size={14} /> {c.name}
              </span>
              <div className="prop-value db-cell">
                <CellEditor db={db} col={c} row={row} mutate={mutate} readOnly={readOnly} variant="bar" />
              </div>
            </div>
          );
        })}
    </div>
  );
}

/* ---------- attachments & comments on records ---------- */

function updateRow(mutate: Mutate, rowId: string, fn: (r: DbRow) => void) {
  mutate((d) => {
    const r = d.rows.find((x) => x.id === rowId);
    if (r) fn(r);
  }, 'step');
}

function RowAttachments({ row, mutate, readOnly }: { row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  return (
    <AttachmentsSection
      items={row.attachments}
      readOnly={readOnly}
      onAdd={(added) => updateRow(mutate, row.id, (r) => void (r.attachments = [...(r.attachments ?? []), ...added]))}
      onRemove={(id) => updateRow(mutate, row.id, (r) => void (r.attachments = (r.attachments ?? []).filter((x) => x.id !== id)))}
    />
  );
}

function RowComments({ row, mutate, readOnly }: { row: DbRow; mutate: Mutate; readOnly?: boolean }) {
  return (
    <CommentsSection
      comments={row.comments}
      readOnly={readOnly}
      onPost={(c) => updateRow(mutate, row.id, (r) => void (r.comments = [...(r.comments ?? []), c]))}
      onEdit={(id, text) =>
        updateRow(mutate, row.id, (r) => {
          const x = r.comments?.find((y) => y.id === id);
          if (x) Object.assign(x, { text, editedAt: Date.now() });
        })
      }
      onDelete={(id) => updateRow(mutate, row.id, (r) => void (r.comments = (r.comments ?? []).filter((y) => y.id !== id)))}
    />
  );
}

function RowModal({
  db,
  row,
  mutate,
  readOnly,
  onClose,
  onDelete,
}: {
  db: Database;
  row: DbRow;
  mutate: Mutate;
  readOnly?: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const title = rowTitle(db, row);
  const openDoc = () => {
    const id = openRowDoc(mutate, db, row);
    onClose();
    navigate(`/doc/${id}`);
  };
  return (
    <Sheet onClose={onClose} label={title || 'Record'}>
      <div className="row-modal">
        <div className="sheet-toolbar">
          <button className="icon-btn" title="Close (Esc)" onClick={onClose}>
            <X size={18} />
          </button>
          <span className="sheet-context truncate">
            <List size={14} /> {db.title || 'Untitled database'}
          </span>
          <div className="spacer" />
          <button className="btn sm" title={row.docId ? 'Open doc' : 'Open as doc'} onClick={openDoc}>
            {row.docId ? <FileText size={14} /> : <FilePlus2 size={14} />} {row.docId ? 'Open doc' : 'Open as doc'}
          </button>
          {!readOnly && (
            <button className="icon-btn danger" title="Delete record" onClick={onDelete}>
              <Trash2 size={17} />
            </button>
          )}
        </div>
        <div className="sheet-content">
          <input
            className="row-modal-title"
            placeholder="Untitled"
            autoFocus={!title}
            readOnly={readOnly}
            value={title}
            onChange={(e) => setTitle(mutate, db, row, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onClose()}
          />
          <RowProperties db={db} row={row} mutate={mutate} readOnly={readOnly} />
          <RowAttachments row={row} mutate={mutate} readOnly={readOnly} />
          <RowComments row={row} mutate={mutate} readOnly={readOnly} />
        </div>
      </div>
    </Sheet>
  );
}
