import type {
  Database,
  DbColumn,
  DbColumnType,
  DbFilter,
  DbOption,
  DbRow,
  DbValue,
  DbViewKind,
  DbViewSettings,
  Person,
  DbRef,
  FilterOp,
  RollupFn,
} from '@weave/model/types';
import { uid } from './id';
import { evaluate, FormulaError, toText, type FValue } from './formula';

export const OPTION_COLORS = ['#8e8c99', '#3e63dd', '#f76b15', '#30a46c', '#e5484d', '#6e56cf', '#d6409f', '#e2a400', '#0f9d8a'];

export const COLUMN_TYPES: { type: DbColumnType; label: string }[] = [
  { type: 'text', label: 'Text' },
  { type: 'number', label: 'Number' },
  { type: 'select', label: 'Select' },
  { type: 'multi', label: 'Multi-select' },
  { type: 'checkbox', label: 'Checkbox' },
  { type: 'date', label: 'Date' },
  { type: 'person', label: 'Person' },
  { type: 'priority', label: 'Priority' },
  { type: 'relation', label: 'Relation (docs)' },
  { type: 'formula', label: 'Formula' },
  { type: 'rollup', label: 'Rollup' },
];

export const COMPUTED = new Set<DbColumnType>(['formula', 'rollup']);

export const ROLLUP_FNS: { fn: RollupFn; label: string; group: string }[] = [
  { fn: 'show_original', label: 'Show original', group: 'Show' },
  { fn: 'count', label: 'Count all', group: 'Count' },
  { fn: 'count_values', label: 'Count values', group: 'Count' },
  { fn: 'count_unique', label: 'Count unique values', group: 'Count' },
  { fn: 'count_empty', label: 'Count empty', group: 'Count' },
  { fn: 'percent_not_empty', label: 'Percent not empty', group: 'Count' },
  { fn: 'sum', label: 'Sum', group: 'Numbers' },
  { fn: 'average', label: 'Average', group: 'Numbers' },
  { fn: 'median', label: 'Median', group: 'Numbers' },
  { fn: 'min', label: 'Min', group: 'Numbers' },
  { fn: 'max', label: 'Max', group: 'Numbers' },
  { fn: 'range', label: 'Range', group: 'Numbers' },
  { fn: 'checked', label: 'Checked', group: 'Checkbox' },
  { fn: 'unchecked', label: 'Unchecked', group: 'Checkbox' },
  { fn: 'percent_checked', label: 'Percent checked', group: 'Checkbox' },
  { fn: 'earliest', label: 'Earliest date', group: 'Dates' },
  { fn: 'latest', label: 'Latest date', group: 'Dates' },
  { fn: 'date_range', label: 'Date range (days)', group: 'Dates' },
];
const PERCENT_FNS = new Set<RollupFn>(['percent_not_empty', 'percent_checked']);

/** Rollups that produce a percentage (shown as a progress ring / bar). */
export function isPercentRollup(col: DbColumn): boolean {
  return col.type === 'rollup' && !!col.rollup && PERCENT_FNS.has(col.rollup.fn);
}

/* ---------- doc lookups (wired to the store at startup; identity in tests) ---------- */

export interface DocLookup {
  title(id: string): string | undefined;
  /** the database stored in a block */
  database?(ref: DbRef): Database | undefined;
  /** the database row whose own doc is `docId` */
  rowOf?(docId: string): { db: Database; row: DbRow } | undefined;
  /** a doc in the current workspace with this exact title (case-insensitive) */
  findDocByTitle?(title: string): string | undefined;
  /** a person by id */
  person?(id: string): Person | undefined;
  /** a person in the current workspace by name (case-insensitive) */
  findPersonByName?(name: string): string | undefined;
}
let docs: DocLookup = { title: () => undefined };
export function setDocLookup(l: DocLookup) {
  docs = l;
}

/** The database row whose own doc is `docId`, if any. */
export function rowOfDoc(docId: string): { db: Database; row: DbRow } | undefined {
  return docs.rowOf?.(docId);
}

/** People a person cell refers to (unknown ids are dropped). */
export function cellPeople(raw: DbValue | undefined): Person[] {
  return (Array.isArray(raw) ? raw : []).map((id) => docs.person?.(id)).filter((p): p is Person => !!p);
}

/** Priority levels run 1–10. */
export function clampPriority(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(10, Math.max(1, Math.round(n)));
}

/** Badge color for a priority: red (8–10), orange (6–7), yellow (4–5), green (1–3). */
export function priorityColor(n: number): string {
  return n >= 8 ? '#e5484d' : n >= 6 ? '#f76b15' : n >= 4 ? '#e2a400' : '#30a46c';
}

export function relationTarget(col: DbColumn): Database | undefined {
  return col.relation?.db ? docs.database?.(col.relation.db) : undefined;
}

/** True for the derived side of a two-way relation. */
export const isReverse = (col: DbColumn) => !!col.relation?.reverseOf;

/** Columns whose cells can be written directly (by typing, import or append). */
export const isWritable = (col: DbColumn) => !COMPUTED.has(col.type) && !isReverse(col);

/**
 * Columns a CSV append can fill. Mirrored (reverse) relations are included: their links are
 * written into the source column of the other database (see AppendResult.reverse).
 */
export const isImportable = (col: DbColumn) => !COMPUTED.has(col.type);

/**
 * The ids a relation cell links to. For the reverse side of a two-way relation they are derived
 * from the source column: the rows of the other database whose source cell contains this row.
 */
export function relationIds(row: DbRow, col: DbColumn): string[] {
  const rev = col.relation?.reverseOf;
  if (rev) {
    const source = relationTarget(col);
    const src = source?.columns.find((c) => c.id === rev);
    if (!source || !src || src.type !== 'relation') return [];
    return source.rows.filter((r) => Array.isArray(r.cells[rev]) && (r.cells[rev] as string[]).includes(row.id)).map((r) => r.id);
  }
  const raw = row.cells[col.id];
  return Array.isArray(raw) ? raw : [];
}

/**
 * Write the reverse side: make exactly the rows `ids` of `source` link to `rowId` through the
 * source column `reverseOf` (adding / removing `rowId` in their cells).
 */
export function linkReverse(source: Database, reverseOf: string, rowId: string, ids: string[]): void {
  const want = new Set(ids);
  for (const r of source.rows) {
    const cur = Array.isArray(r.cells[reverseOf]) ? (r.cells[reverseOf] as string[]) : [];
    const has = cur.includes(rowId);
    if (want.has(r.id) && !has) r.cells[reverseOf] = [...cur, rowId];
    else if (!want.has(r.id) && has) r.cells[reverseOf] = cur.filter((x) => x !== rowId);
  }
}

/** The reverse column to add to `target` when making `colId` of `source` two-way. */
export function newReverseColumn(source: Database, sourceRef: DbRef, colId: string, target: Database): DbColumn {
  return {
    id: uid(),
    name: uniqueName(target, source.title.trim() || 'Related'),
    type: 'relation',
    relation: { db: { ...sourceRef }, reverseOf: colId },
  };
}

/**
 * A database for a duplicated block / doc / canvas copy, fully independent of the original:
 * rows get new ids and no row docs (which belong to the original's rows — sharing them would make
 * a title edit in one rename the other), links between its own rows follow the new ids, and
 * two-way relations become one-way. The links a two-way relation showed when the copy was made
 * are kept as ordinary values.
 */
export function copyDatabase(src: Database): Database {
  const db: Database = JSON.parse(JSON.stringify(src));
  const ids = new Map(db.rows.map((r) => [r.id, uid()]));
  const shown = new Map<string, string[]>(); // `${rowId}:${colId}` → links a reverse column displays now
  for (const c of src.columns) if (c.relation?.reverseOf) for (const r of src.rows) shown.set(`${r.id}:${c.id}`, relationIds(r, c));
  db.columns = db.columns.map((c) => {
    if (!c.relation) return c;
    const { pair: _pair, reverseOf: _rev, ...rest } = c.relation;
    void _pair;
    void _rev;
    return { ...c, relation: rest };
  });
  const relCols = db.columns.filter((c) => c.type === 'relation');
  db.rows = db.rows.map((r) => {
    const cells = { ...r.cells };
    for (const c of relCols) {
      const v = shown.get(`${r.id}:${c.id}`) ?? cells[c.id];
      if (Array.isArray(v)) cells[c.id] = v.map((x) => ids.get(x) ?? x);
    }
    const { docId: _doc, ...row } = r;
    void _doc;
    return { ...row, id: ids.get(r.id)!, cells };
  });
  return db;
}

/** prop("Name"), with any of the quote styles the formula tokenizer accepts (and \-escapes inside) */
const PROP_REF = /(\bprop\s*\(\s*)(["'“])((?:\\.|(?!\2|”)[^\\])*)(["'”])(\s*\))/gi;

/**
 * Rename a column and rewrite every formula in the database that refers to it with
 * prop("old name") (matched case-insensitively, like formulas look columns up).
 */
export function renameColumn(db: Database, colId: string, name: string): void {
  const col = db.columns.find((c) => c.id === colId);
  const next = name.trim();
  if (!col || !next || col.name === next) return;
  const old = col.name.toLowerCase();
  col.name = next;
  const quoted = `"${next.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  for (const c of db.columns) {
    if (c.type !== 'formula' || !c.formula) continue;
    c.formula = c.formula.replace(PROP_REF, (m, open: string, _q: string, inner: string, _q2: string, close: string) =>
      inner.replace(/\\(.)/g, '$1').toLowerCase() === old ? `${open}${quoted}${close}` : m,
    );
  }
}

/** Remove a column and every view / grouping setting that mentions it. */
export function deleteColumn(db: Database, colId: string): void {
  db.columns = db.columns.filter((c) => c.id !== colId);
  for (const r of db.rows) delete r.cells[colId];
  if (db.groupBy === colId) db.groupBy = db.columns.find(groupable)?.id;
  for (const v of Object.values(db.views ?? {})) {
    if (!v) continue;
    if (v.sort?.col === colId) delete v.sort;
    v.filters = v.filters?.filter((f) => f.col !== colId);
    v.hidden = v.hidden?.filter((h) => h !== colId);
    if (v.widths) delete v.widths[colId];
    if (v.lanes) delete v.lanes[colId];
    if (v.laneOrder) delete v.laneOrder[colId];
  }
  if (db.sort?.col === colId) delete db.sort;
  for (const c of db.columns) {
    if (c.relation?.pair === colId) c.relation = { ...c.relation, pair: undefined };
  }
}

/* ---------- creation ---------- */

export function newOption(name: string, index: number): DbOption {
  return { id: uid(), name, color: OPTION_COLORS[index % OPTION_COLORS.length] };
}

export function newDatabase(view: DbViewKind = 'table'): Database {
  const todo = newOption('Todo', 0);
  const doing = newOption('In progress', 1);
  const done = newOption('Done', 3);
  const title: DbColumn = { id: uid(), name: 'Title', type: 'title' };
  const status: DbColumn = { id: uid(), name: 'Status', type: 'select', options: [todo, doing, done] };
  const due: DbColumn = { id: uid(), name: 'Due', type: 'date' };
  const row = (): DbRow => ({ id: uid(), cells: { [status.id]: todo.id } });
  return { title: '', columns: [title, status, due], rows: [row(), row(), row()], view, groupBy: status.id };
}

export function titleColumn(db: Database): DbColumn {
  return db.columns.find((c) => c.type === 'title') ?? db.columns[0];
}

export function optionName(col: DbColumn, id: unknown): string {
  return col.options?.find((o) => o.id === id)?.name ?? '';
}

/* ---------- cell values ---------- */

/** Display text for a *stored* value of a non-computed column. */
export function displayValue(col: DbColumn, v: DbValue | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  switch (col.type) {
    case 'select':
      return optionName(col, v);
    case 'multi':
      return (Array.isArray(v) ? v : []).map((id) => optionName(col, id)).filter(Boolean).join(', ');
    case 'checkbox':
      return v ? '✓' : '';
    case 'number':
    case 'priority':
      return typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    case 'person':
      return cellPeople(v).map((p) => p.name).join(', ');
    case 'relation':
      return (Array.isArray(v) ? v : []).map((id) => docs.title(id)).filter((t): t is string => t !== undefined).map((t) => t || 'Untitled').join(', ');
    default:
      return String(v);
  }
}

export type CellResult = { value: FValue; error?: string };

/** The title of a row: its linked doc's title when it has one. */
export function rowTitle(db: Database, row: DbRow): string {
  if (row.docId) {
    const t = docs.title(row.docId);
    if (t !== undefined) return t;
  }
  const v = row.cells[titleColumn(db).id];
  return typeof v === 'string' ? v : '';
}

/**
 * The value a formula sees for a column, and the basis for filtering / sorting.
 * select → option name, multi → names, relation → doc titles, formula → computed.
 */
export function cellValue(db: Database, row: DbRow, col: DbColumn, stack: Set<string> = new Set()): CellResult {
  const raw = row.cells[col.id];
  switch (col.type) {
    case 'title':
      return { value: rowTitle(db, row) };
    case 'select':
      return { value: optionName(col, raw) || null };
    case 'multi':
      return { value: (Array.isArray(raw) ? raw : []).map((id) => optionName(col, id)).filter(Boolean) };
    case 'relation':
      return { value: relationTitles(row, col) };
    case 'rollup':
      return rollupValue(db, row, col, stack);
    case 'checkbox':
      return { value: !!raw };
    case 'number':
    case 'priority':
      return { value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null };
    case 'person':
      return { value: cellPeople(raw).map((p) => p.name) };
    case 'formula': {
      const key = `${row.id}:${col.id}`;
      if (stack.has(key)) return { value: null, error: 'Circular reference' };
      const next = new Set(stack).add(key);
      try {
        const value = evaluate(col.formula ?? '', (name) => {
          const target = db.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
          if (!target) throw new FormulaError(`No column named “${name}”`);
          const r = cellValue(db, row, target, next);
          if (r.error) throw new FormulaError(r.error);
          return r.value;
        });
        return { value };
      } catch (e) {
        return { value: null, error: e instanceof Error ? e.message : String(e) };
      }
    }
    default:
      return { value: raw === undefined || raw === '' ? null : (raw as FValue) };
  }
}

/** Titles of the docs / rows a relation cell links to (missing targets are dropped). */
function relationTitles(row: DbRow, col: DbColumn): string[] {
  const ids = relationIds(row, col);
  if (col.relation?.db) {
    const target = relationTarget(col);
    if (!target) return [];
    return ids
      .map((id) => target.rows.find((r) => r.id === id))
      .filter((r): r is DbRow => !!r)
      .map((r) => rowTitle(target, r) || 'Untitled');
  }
  return ids
    .map((id) => docs.title(id))
    .filter((t): t is string => t !== undefined)
    .map((t) => t || 'Untitled');
}

/* ---------- rollups ---------- */

function rollupValue(db: Database, row: DbRow, col: DbColumn, stack: Set<string>): CellResult {
  const rc = col.rollup;
  const rel = rc && db.columns.find((c) => c.id === rc.relation && c.type === 'relation');
  if (!rc || !rel) return { value: null, error: 'Choose a relation column' };
  const key = `${row.id}:${col.id}`;
  if (stack.has(key)) return { value: null, error: 'Circular reference' };
  const next = new Set(stack).add(key);
  const ids = relationIds(row, rel);
  const values: FValue[] = [];
  try {
    if (rel.relation?.db) {
      const target = relationTarget(rel);
      if (!target) return { value: null, error: 'Linked database not found' };
      const prop = rc.prop === '__title' ? null : target.columns.find((c) => c.id === rc.prop);
      if (rc.prop !== '__title' && !prop) return { value: null, error: 'Property not found' };
      for (const id of ids) {
        const r = target.rows.find((x) => x.id === id);
        if (!r) continue;
        if (!prop) values.push(rowTitle(target, r));
        else {
          const res = cellValue(target, r, prop, next);
          if (res.error) return { value: null, error: res.error };
          values.push(prop.type === 'checkbox' ? !!r.cells[prop.id] : res.value);
        }
      }
    } else {
      for (const id of ids) {
        const title = docs.title(id);
        if (title === undefined) continue; // deleted doc
        if (rc.prop === '__title') {
          values.push(title);
          continue;
        }
        const loc = docs.rowOf?.(id);
        const c = loc?.db.columns.find((x) => x.name.toLowerCase() === rc.prop.toLowerCase());
        if (!loc || !c) {
          values.push(null);
          continue;
        }
        const res = cellValue(loc.db, loc.row, c, next);
        if (res.error) return { value: null, error: res.error };
        values.push(res.value);
      }
    }
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
  return { value: aggregate(rc.fn, values) };
}

const isBlank = (v: FValue) => v === null || v === '' || (Array.isArray(v) && v.length === 0);
const asNumber = (v: FValue): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;
const DAY = 864e5;

/** Aggregate one value per linked item. Multi-valued items (lists) are flattened where it makes sense. */
export function aggregate(fn: RollupFn, values: FValue[]): FValue {
  const flat = values.flatMap((v) => (Array.isArray(v) ? v : [v]));
  const filled = flat.filter((v) => !isBlank(v));
  const nums = flat.map(asNumber).filter((n): n is number => n !== null);
  const dates = flat.filter((v): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)).map((v) => v.slice(0, 10)).sort();
  const pct = (n: number) => (values.length ? Math.round((100 * n) / values.length) : null);
  const round = (n: number) => Math.round(n * 1e10) / 1e10;
  switch (fn) {
    case 'show_original':
      return filled;
    case 'count':
      return values.length;
    case 'count_values':
      return filled.length;
    case 'count_unique':
      return new Set(filled.map((v) => toText(v))).size;
    case 'count_empty':
      return values.filter(isBlank).length;
    case 'percent_not_empty':
      return pct(values.filter((v) => !isBlank(v)).length);
    case 'sum':
      return round(nums.reduce((a, b) => a + b, 0));
    case 'average':
      return nums.length ? round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
    case 'median': {
      if (!nums.length) return null;
      const s = [...nums].sort((a, b) => a - b);
      const m = Math.floor(s.length / 2);
      return s.length % 2 ? s[m] : round((s[m - 1] + s[m]) / 2);
    }
    case 'min':
      return nums.length ? Math.min(...nums) : null;
    case 'max':
      return nums.length ? Math.max(...nums) : null;
    case 'range':
      return nums.length ? round(Math.max(...nums) - Math.min(...nums)) : null;
    case 'checked':
      return values.filter((v) => v === true).length;
    case 'unchecked':
      return values.filter((v) => v !== true).length;
    case 'percent_checked':
      return pct(values.filter((v) => v === true).length);
    case 'earliest':
      return dates[0] ?? null;
    case 'latest':
      return dates[dates.length - 1] ?? null;
    case 'date_range': {
      if (!dates.length) return null;
      const d = (s: string) => {
        const [y, m, dd] = s.split('-').map(Number);
        return new Date(y, m - 1, dd).getTime();
      };
      return Math.round((d(dates[dates.length - 1]) - d(dates[0])) / DAY);
    }
  }
}

/** Human-readable cell text (search, export, cards, sorting). */
export function cellText(db: Database, row: DbRow, col: DbColumn): string {
  if (col.type === 'checkbox') return row.cells[col.id] ? '✓' : '';
  const r = cellValue(db, row, col);
  if (r.error) return '';
  const t = toText(r.value);
  return t && col.type === 'rollup' && col.rollup && PERCENT_FNS.has(col.rollup.fn) ? `${t}%` : t;
}

/** Point a relation column at a database (or back at docs). Existing links are cleared. */
export function setRelationTarget(db: Database, colId: string, ref: DbRef | undefined): void {
  const col = db.columns.find((c) => c.id === colId);
  if (!col || col.type !== 'relation') return;
  const same = (col.relation?.db?.docId ?? '') === (ref?.docId ?? '') && (col.relation?.db?.blockId ?? '') === (ref?.blockId ?? '');
  if (same) return;
  col.relation = ref ? { db: { ...ref } } : undefined;
  for (const r of db.rows) r.cells[colId] = [];
  // lanes pointed at the old target's docs / rows
  const kv = db.views?.kanban;
  if (kv?.lanes) delete kv.lanes[colId];
  if (kv?.laneOrder) delete kv.laneOrder[colId];
  // rollups over this relation now point at different properties
  for (const c of db.columns) if (c.rollup?.relation === colId) c.rollup = { ...c.rollup, prop: '__title' };
}

/* ---------- column type changes ---------- */

/**
 * Convert every row's value when a column changes type, keeping as much meaning as possible
 * (e.g. text "Done" becomes the select option "Done").
 */
export function changeColumnType(db: Database, colId: string, type: DbColumnType): void {
  const col = db.columns.find((c) => c.id === colId);
  if (!col || col.type === 'title' || col.type === type) return;
  const wasMulti = col.type === 'multi' || col.type === 'relation' || col.type === 'person';
  const oldOptions = col.options?.slice() ?? [];
  const texts = db.rows.map((r) => cellText(db, r, col));
  col.type = type;
  if (type === 'select' || type === 'multi') {
    const names = new Map(oldOptions.map((o) => [o.name, o] as const));
    for (const t of texts.flatMap((t) => (wasMulti ? t.split(', ') : [t]))) {
      if (t && !names.has(t)) names.set(t, newOption(t, names.size));
    }
    col.options = [...names.values()];
  } else delete col.options;
  if (type === 'formula') col.formula = col.formula ?? '';
  else delete col.formula;
  if (type === 'rollup') {
    const rel = db.columns.find((c) => c.type === 'relation');
    col.rollup = col.rollup ?? { relation: rel?.id ?? '', prop: '__title', fn: 'show_original' };
  } else delete col.rollup;
  if (type !== 'relation') delete col.relation;
  db.rows.forEach((r, i) => {
    const t = texts[i];
    let v: DbValue = null;
    if (type === 'text') v = t || null;
    else if (type === 'number') v = t && Number.isFinite(parseFloat(t)) ? parseFloat(t) : null;
    else if (type === 'checkbox') v = !!t && !/^(false|no|0)$/i.test(t);
    else if (type === 'date') v = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
    else if (type === 'select') v = col.options!.find((o) => o.name === t.split(', ')[0])?.id ?? null;
    else if (type === 'multi') {
      const parts = wasMulti ? t.split(', ').filter(Boolean) : t ? [t] : [];
      v = col.options!.filter((o) => parts.includes(o.name)).map((o) => o.id);
    } else if (type === 'relation') v = [];
    else if (type === 'person') {
      const names = wasMulti ? t.split(', ').filter(Boolean) : t ? [t] : [];
      v = names.map((n) => docs.findPersonByName?.(n)).filter((x): x is string => !!x);
    } else if (type === 'priority') v = clampPriority(t);
    if (COMPUTED.has(type)) delete r.cells[colId];
    else r.cells[colId] = v;
  });
  if (db.groupBy === colId && !groupable(col)) db.groupBy = db.columns.find(groupable)?.id;
  // hand-made lanes were for the old type
  const kv = db.views?.kanban;
  if (kv?.lanes) delete kv.lanes[colId];
  if (kv?.laneOrder) delete kv.laneOrder[colId];
}

/* ---------- per-view settings ---------- */

export interface ResolvedView {
  hidden: string[];
  widths: Record<string, number>;
  filters: DbFilter[];
  filterMode: 'and' | 'or';
  sort?: { col: string; dir: 'asc' | 'desc' };
  lanes: Record<string, string[]>;
  laneOrder: Record<string, string[]>;
}

export function viewSettings(db: Database, view: DbViewKind = db.view): ResolvedView {
  const v: DbViewSettings = db.views?.[view] ?? {};
  return {
    hidden: v.hidden ?? [],
    widths: v.widths ?? {},
    filters: v.filters ?? [],
    filterMode: v.filterMode ?? 'and',
    sort: v.sort ?? (view === 'table' ? db.sort : undefined),
    lanes: v.lanes ?? {},
    laneOrder: v.laneOrder ?? {},
  };
}

/** Mutate (an Immer draft of) one view's settings, creating them on first use. */
export function editView(db: Database, view: DbViewKind, fn: (v: DbViewSettings) => void) {
  db.views ??= {};
  const v = (db.views[view] ??= {});
  if (view === 'table' && db.sort && !v.sort) v.sort = db.sort;
  if (view === 'table') delete db.sort;
  fn(v);
}

export function visibleColumns(db: Database, view: DbViewKind = db.view): DbColumn[] {
  const hidden = new Set(viewSettings(db, view).hidden);
  return db.columns.filter((c) => c.type === 'title' || !hidden.has(c.id));
}

/* ---------- filters ---------- */

const TEXT_OPS: FilterOp[] = ['contains', 'not_contains', 'is', 'is_not', 'empty', 'not_empty'];

export function opsFor(type: DbColumnType): FilterOp[] {
  switch (type) {
    case 'number':
    case 'priority':
      return ['is', 'is_not', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'];
    case 'person':
      return ['contains', 'not_contains', 'empty', 'not_empty'];
    case 'select':
      return ['is', 'is_not', 'empty', 'not_empty'];
    case 'multi':
      return ['contains', 'not_contains', 'empty', 'not_empty'];
    case 'checkbox':
      return ['checked', 'unchecked'];
    case 'date':
      return ['is', 'before', 'after', 'empty', 'not_empty'];
    case 'relation':
      return ['contains', 'not_contains', 'empty', 'not_empty'];
    case 'formula':
    case 'rollup':
      return [...TEXT_OPS, 'gt', 'lt'];
    default:
      return TEXT_OPS;
  }
}

export const OP_LABEL: Record<FilterOp, string> = {
  contains: 'contains',
  not_contains: 'does not contain',
  is: 'is',
  is_not: 'is not',
  empty: 'is empty',
  not_empty: 'is not empty',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  before: 'is before',
  after: 'is after',
  checked: 'is checked',
  unchecked: 'is unchecked',
};

export const OPS_WITHOUT_VALUE = new Set<FilterOp>(['empty', 'not_empty', 'checked', 'unchecked']);

function matches(db: Database, row: DbRow, f: DbFilter): boolean {
  const col = db.columns.find((c) => c.id === f.col);
  if (!col) return true;
  const raw = row.cells[col.id];
  const text = cellText(db, row, col);
  const empty = col.type === 'checkbox' ? !raw : !text;
  if (f.op === 'empty') return empty;
  if (f.op === 'not_empty') return !empty;
  if (f.op === 'checked') return !!raw;
  if (f.op === 'unchecked') return !raw;
  const v = f.value;
  // an incomplete filter (no value yet) does not hide anything
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return true;

  if (col.type === 'select') return f.op === 'is' ? raw === v : raw !== v;
  if (col.type === 'multi' || col.type === 'person') {
    const has = Array.isArray(raw) && raw.includes(String(v));
    return f.op === 'contains' ? has : !has;
  }
  const numeric = col.type === 'number' || col.type === 'priority';
  if (numeric || ((f.op === 'gt' || f.op === 'lt') && COMPUTED.has(col.type))) {
    const n = numeric ? (typeof raw === 'number' ? raw : null) : Number.isFinite(parseFloat(text)) ? parseFloat(text) : null;
    const x = Number(v);
    if (n === null || !Number.isFinite(x)) return f.op === 'is_not';
    switch (f.op) {
      case 'is':
        return n === x;
      case 'is_not':
        return n !== x;
      case 'gt':
        return n > x;
      case 'gte':
        return n >= x;
      case 'lt':
        return n < x;
      case 'lte':
        return n <= x;
    }
  }
  if (col.type === 'date') {
    const d = typeof raw === 'string' ? raw : '';
    if (!d) return false;
    if (f.op === 'is') return d === v;
    if (f.op === 'before') return d < String(v);
    if (f.op === 'after') return d > String(v);
  }
  const hay = text.toLowerCase();
  const needle = String(v).toLowerCase();
  switch (f.op) {
    case 'contains':
      return hay.includes(needle);
    case 'not_contains':
      return !hay.includes(needle);
    case 'is':
      return hay === needle;
    case 'is_not':
      return hay !== needle;
  }
  return true;
}

export function passesFilters(db: Database, row: DbRow, view: DbViewKind = db.view): boolean {
  const { filters, filterMode } = viewSettings(db, view);
  const active = filters.filter((f) => db.columns.some((c) => c.id === f.col));
  if (!active.length) return true;
  return filterMode === 'or' ? active.some((f) => matches(db, row, f)) : active.every((f) => matches(db, row, f));
}

/* ---------- visible rows: search + filters + sort ---------- */

export function visibleRows(db: Database, query = '', view: DbViewKind = db.view): DbRow[] {
  const q = query.trim().toLowerCase();
  let rows = db.rows.filter(
    (r) => passesFilters(db, r, view) && (!q || db.columns.some((c) => cellText(db, r, c).toLowerCase().includes(q))),
  );
  const sort = viewSettings(db, view).sort;
  const col = sort && db.columns.find((c) => c.id === sort.col);
  if (sort && col) {
    const dir = sort.dir === 'asc' ? 1 : -1;
    const key = (r: DbRow): number | string | null => {
      const v = r.cells[col.id];
      if (col.type === 'number' || col.type === 'priority') return typeof v === 'number' ? v : null;
      if (col.type === 'checkbox') return v ? 1 : 0;
      if (col.type === 'select') {
        const i = col.options?.findIndex((o) => o.id === v) ?? -1;
        return i < 0 ? null : i;
      }
      if (COMPUTED.has(col.type)) {
        const res = cellValue(db, r, col).value;
        if (typeof res === 'number') return res;
      }
      const t = cellText(db, r, col);
      return t ? t.toLowerCase() : null;
    };
    rows = rows
      .map((r) => ({ r, k: key(r) }))
      // empty values always sink to the bottom, whichever direction
      .sort((a, b) => (a.k === null ? (b.k === null ? 0 : 1) : b.k === null ? -1 : a.k < b.k ? -dir : a.k > b.k ? dir : 0))
      .map((x) => x.r);
  }
  return rows;
}

/* ---------- kanban ---------- */

/** Any column except the title can group a kanban board. */
export function groupable(col: DbColumn): boolean {
  return col.type !== 'title';
}

/** Whether dragging a card to another lane can change its value (computed columns can't). */
export function lanesWritable(col: DbColumn): boolean {
  return isWritable(col);
}

/** Groupings whose lanes come from cell values and can also be added by hand. */
export const VALUE_LANE_TYPES = new Set<DbColumnType>(['text', 'number', 'date', 'priority']);

/**
 * Canonical lane key for a value typed by the user, or null if it isn't valid for the column
 * ("3.0" → "3" for numbers, yyyy-mm-dd for dates, trimmed text).
 */
export function normalizeLaneKey(col: DbColumn, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (col.type === 'number') {
    const n = Number(v.replace(/,/g, ''));
    return Number.isFinite(n) ? String(n) : null;
  }
  if (col.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  if (col.type === 'priority') {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 10 ? String(n) : null;
  }
  if (col.type === 'relation') {
    // a lane per linked doc / row: the key must be an existing target
    if (col.relation?.db) return relationTarget(col)?.rows.some((r) => r.id === v) ? v : null;
    return docs.title(v) !== undefined ? v : null;
  }
  return col.type === 'text' ? v : null;
}

/** Whether lanes can be added by hand for this grouping column. */
export function canAddLanes(col: DbColumn): boolean {
  return VALUE_LANE_TYPES.has(col.type) || (col.type === 'relation' && !isReverse(col));
}

/** Stable id of a lane (its key, or '__none' for the "no value" lane). */
export const laneId = (key: string | null) => key ?? '__none';

/** Lanes added by hand for this column (valid ones only). */
export function extraLanes(db: Database, col: DbColumn): string[] {
  const keys = viewSettings(db, 'kanban').lanes?.[col.id] ?? [];
  return keys.filter((k) => normalizeLaneKey(col, k) === k);
}

/** Add a hand-made lane. Returns false if it is invalid or already exists. */
export function addLane(db: Database, colId: string, raw: string): boolean {
  const col = db.columns.find((c) => c.id === colId);
  if (!col || !canAddLanes(col)) return false;
  const key = normalizeLaneKey(col, raw);
  if (key === null) return false;
  const existing = kanbanGroups({ ...db, groupBy: colId }, db.rows) ?? [];
  if (existing.some((g) => g.key === key)) return false;
  editView(db, 'kanban', (v) => void (v.lanes = { ...(v.lanes ?? {}), [colId]: [...(v.lanes?.[colId] ?? []), key] }));
  return true;
}

export function removeLane(db: Database, colId: string, key: string): void {
  editView(db, 'kanban', (v) => {
    const next = (v.lanes?.[colId] ?? []).filter((k) => k !== key);
    v.lanes = { ...(v.lanes ?? {}), [colId]: next };
    if (!next.length) delete v.lanes[colId];
  });
}

export interface KanbanGroup {
  /**
   * The lane's value: option id (select / multi), 'true' / 'false' (checkbox), linked id
   * (relation), the value itself (text, number, date, computed). null = "no value".
   */
  key: string | null;
  name: string;
  color: string;
  rows: DbRow[];
  /** added by hand (text / number / date); can be removed while empty */
  custom?: boolean;
}

const NEUTRAL = 'var(--text-3)';

function formatLaneDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Group rows into lanes by the database's `groupBy` column, in the board's custom lane order
 * when one is set (lanes not in it keep their natural order, after the ordered ones).
 */
export function kanbanGroups(db: Database, rows: DbRow[]): KanbanGroup[] | null {
  const groups = computeGroups(db, rows);
  const col = db.columns.find((c) => c.id === db.groupBy);
  const order = col ? viewSettings(db, 'kanban').laneOrder[col.id] : undefined;
  if (!groups || !order?.length) return groups;
  const pos = new Map(order.map((k, i) => [k, i]));
  return groups
    .map((g, i) => ({ g, i, p: pos.get(laneId(g.key)) }))
    .sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity) || a.i - b.i)
    .map((x) => x.g);
}

/** Move lane `dragKey` next to lane `targetKey` (before it, or after with `after`). */
export function moveLane(db: Database, colId: string, dragKey: string | null, targetKey: string | null, after = false): void {
  const current = (kanbanGroups({ ...db, groupBy: colId }, db.rows) ?? []).map((g) => laneId(g.key));
  const from = laneId(dragKey);
  const to = laneId(targetKey);
  if (from === to || !current.includes(from) || !current.includes(to)) return;
  const next = current.filter((k) => k !== from);
  next.splice(next.indexOf(to) + (after ? 1 : 0), 0, from);
  editView(db, 'kanban', (v) => void (v.laneOrder = { ...(v.laneOrder ?? {}), [colId]: next }));
}

export function resetLaneOrder(db: Database, colId: string): void {
  editView(db, 'kanban', (v) => {
    if (!v.laneOrder) return;
    const next = { ...v.laneOrder };
    delete next[colId];
    v.laneOrder = next;
  });
}

function computeGroups(db: Database, rows: DbRow[]): KanbanGroup[] | null {
  const col = db.columns.find((c) => c.id === db.groupBy);
  if (!col || !groupable(col)) return null;
  const none: KanbanGroup = { key: null, name: `No ${col.name}`, color: NEUTRAL, rows: [] };

  if (col.type === 'checkbox') {
    return [
      { key: 'false', name: `${col.name}: unchecked`, color: NEUTRAL, rows: rows.filter((r) => !r.cells[col.id]) },
      { key: 'true', name: `${col.name}: checked`, color: '#30a46c', rows: rows.filter((r) => !!r.cells[col.id]) },
    ];
  }

  if (col.type === 'select' || col.type === 'multi') {
    const groups: KanbanGroup[] = [none, ...(col.options ?? []).map((o) => ({ key: o.id, name: o.name, color: o.color, rows: [] as DbRow[] }))];
    for (const r of rows) {
      const v = r.cells[col.id];
      const ids = col.type === 'multi' ? (Array.isArray(v) ? v : []) : typeof v === 'string' ? [v] : [];
      const hits = groups.filter((g) => g.key !== null && ids.includes(g.key));
      // a multi-select card appears in the lane of every option it has
      if (hits.length) hits.forEach((g) => g.rows.push(r));
      else none.rows.push(r);
    }
    return groups;
  }

  if (col.type === 'person') {
    // one lane per person; a card assigned to several people appears in each of their lanes
    const lanes = new Map<string, KanbanGroup>();
    for (const r of rows) {
      const people = cellPeople(r.cells[col.id]);
      if (!people.length) none.rows.push(r);
      for (const p of people) {
        if (!lanes.has(p.id)) lanes.set(p.id, { key: p.id, name: p.name, color: p.color, rows: [] });
        lanes.get(p.id)!.rows.push(r);
      }
    }
    return [none, ...[...lanes.values()].sort((a, b) => a.name.localeCompare(b.name))];
  }

  if (col.type === 'relation') {
    // one lane per linked doc / row; a card appears in each lane it links to
    const target = relationTarget(col);
    const label = (id: string) =>
      col.relation?.db ? (target ? rowTitle(target, target.rows.find((r) => r.id === id) ?? { id, cells: {} }) : '') : docs.title(id) ?? '';
    const lanes = new Map<string, KanbanGroup>();
    for (const r of rows) {
      const ids = relationIds(r, col).filter((id) => (col.relation?.db ? target?.rows.some((x) => x.id === id) : docs.title(id) !== undefined));
      if (!ids.length) none.rows.push(r);
      for (const id of ids) {
        if (!lanes.has(id)) lanes.set(id, { key: id, name: label(id) || 'Untitled', color: NEUTRAL, rows: [] });
        lanes.get(id)!.rows.push(r);
      }
    }
    if (canAddLanes(col)) {
      for (const id of extraLanes(db, col)) {
        const lane = lanes.get(id);
        if (lane) lane.custom = true;
        else lanes.set(id, { key: id, name: label(id) || 'Untitled', color: NEUTRAL, rows: [], custom: true });
      }
    }
    return [none, ...[...lanes.values()].sort((a, b) => a.name.localeCompare(b.name))];
  }

  // text, number, date and computed columns: one lane per distinct value
  const lanes = new Map<string, KanbanGroup>();
  for (const r of rows) {
    let key: string;
    if (col.type === 'number' || col.type === 'priority') {
      const v = r.cells[col.id];
      key = typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    } else if (col.type === 'date') {
      const v = r.cells[col.id];
      key = typeof v === 'string' ? v : '';
    } else key = cellText(db, r, col).trim();
    if (!key) {
      none.rows.push(r);
      continue;
    }
    if (!lanes.has(key)) lanes.set(key, { key, name: col.type === 'date' ? formatLaneDate(key) : key, color: NEUTRAL, rows: [] });
    lanes.get(key)!.rows.push(r);
  }
  if (VALUE_LANE_TYPES.has(col.type)) {
    for (const key of extraLanes(db, col)) {
      const lane = lanes.get(key);
      if (lane) lane.custom = true;
      else lanes.set(key, { key, name: col.type === 'date' ? formatLaneDate(key) : key, color: NEUTRAL, rows: [], custom: true });
    }
  }
  const numeric = col.type === 'number' || col.type === 'priority' || (COMPUTED.has(col.type) && [...lanes.keys()].every((k) => Number.isFinite(Number(k))));
  const sorted = [...lanes.values()].sort((a, b) =>
    col.type === 'priority'
      ? Number(b.key) - Number(a.key) // highest priority first
      : numeric
        ? Number(a.key) - Number(b.key)
        : col.type === 'date'
          ? a.key!.localeCompare(b.key!)
          : a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  if (col.type === 'priority') for (const l of sorted) l.color = priorityColor(Number(l.key));
  return [none, ...sorted];
}

/** Cell value that puts a card into a lane (undefined: the column can't be set this way). */
export function laneValue(col: DbColumn, key: string | null): DbValue | undefined {
  if (!lanesWritable(col)) return undefined;
  switch (col.type) {
    case 'checkbox':
      return key === 'true';
    case 'multi':
    case 'relation':
    case 'person':
      return key ? [key] : [];
    case 'number':
    case 'priority':
      return key === null ? null : Number(key);
    default:
      return key;
  }
}

/**
 * Move a card from one lane to another (optionally before another card). Multi-valued columns
 * (multi-select, relation) swap the source value for the target value. Computed columns only
 * allow reordering within a lane.
 */
export function moveCard(db: Database, rowId: string, toKey: string | null, beforeRowId: string | null, fromKey?: string | null): void {
  const col = db.columns.find((c) => c.id === db.groupBy);
  const i = db.rows.findIndex((r) => r.id === rowId);
  if (!col || i < 0 || rowId === beforeRowId) return;
  const changesLane = fromKey === undefined || fromKey !== toKey;
  if (changesLane && !lanesWritable(col)) return;
  const [row] = db.rows.splice(i, 1);
  if (changesLane) {
    if (col.type === 'multi' || col.type === 'relation' || col.type === 'person') {
      const cur = Array.isArray(row.cells[col.id]) ? (row.cells[col.id] as string[]) : [];
      if (toKey === null) row.cells[col.id] = [];
      else row.cells[col.id] = [...cur.filter((x) => x !== fromKey && x !== toKey), toKey];
    } else {
      const v = laneValue(col, toKey);
      if (v !== undefined) row.cells[col.id] = v;
    }
  }
  const j = beforeRowId ? db.rows.findIndex((r) => r.id === beforeRowId) : -1;
  if (j < 0) db.rows.push(row);
  else db.rows.splice(j, 0, row);
}

/* ---------- import / export ---------- */

const BOOL_TRUE = /^(true|yes|y|x|✓|✔|1|done|checked)$/i;
const BOOL_ANY = /^(true|false|yes|no|y|n|x|✓|✔|1|0|done|checked|unchecked)$/i;

/** 1234.5, 1,234.5 (comma = thousands) */
const US_NUMBER = /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/;
/** 1234,5, 1.234,5 (comma = decimal point, as in semicolon-separated CSVs from much of Europe) */
const EU_NUMBER = /^-?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/;
/** identifiers that only look numeric: postcodes, IDs, phone numbers (leading zeros would be lost) */
const LEADING_ZERO = /^-?0\d/;

/**
 * A number written either way (see US_NUMBER / EU_NUMBER), or null. "1,500" reads as US
 * thousands (1500); "1,5" can only be a decimal comma (1.5).
 */
export function parseNumber(text: string): number | null {
  const v = text.trim();
  if (!v || LEADING_ZERO.test(v)) return null;
  let n = NaN;
  if (US_NUMBER.test(v)) n = Number(v.replace(/,/g, ''));
  else if (EU_NUMBER.test(v)) n = Number(v.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function inferType(values: string[], header = ''): DbColumnType {
  const vals = values.map((v) => v.trim()).filter(Boolean);
  if (!vals.length) return 'text';
  // a "Priority" column of whole numbers 1–10
  if (/^(priority|prio|p)$/i.test(header.trim()) && vals.every((v) => /^(10|[1-9])$/.test(v))) return 'priority';
  // a number column only if every value reads as one; "007" or "02134" keep their zeros as text
  if (vals.every((v) => parseNumber(v) !== null)) {
    // 0/1-only columns read better as checkboxes
    return vals.every((v) => v === '0' || v === '1') && vals.length > 1 ? 'checkbox' : 'number';
  }
  if (vals.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v))) return 'date';
  if (vals.every((v) => BOOL_ANY.test(v)) && new Set(vals.map((v) => BOOL_TRUE.test(v))).size === 2) return 'checkbox';
  const distinct = new Set(vals);
  if (vals.some((v) => /[,;] /.test(v)) && vals.every((v) => v.length < 60)) {
    const parts = new Set(vals.flatMap((v) => v.split(/[,;] /)));
    if (parts.size <= Math.max(3, vals.length)) return 'multi';
  }
  if (distinct.size <= Math.min(10, Math.ceil(vals.length / 2)) && vals.every((v) => v.length <= 40)) return 'select';
  return 'text';
}

function isoDate(v: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(v);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  // only accept unambiguous textual dates ("Jan 5, 2026", "5 January 2026")
  if (/[a-z]{3}/i.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) {
      const d = new Date(t);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return null;
}

/** Find (or create) a select option by name, case-insensitively. Mutates `col.options`. */
function optionFor(col: DbColumn, name: string): string {
  col.options ??= [];
  const hit = col.options.find((o) => o.name.toLowerCase() === name.toLowerCase());
  if (hit) return hit.id;
  const o = newOption(name, col.options.length);
  col.options.push(o);
  return o.id;
}

/** Resolve a relation value written as text (a doc or row title) to an id. */
function relationIdFor(col: DbColumn, title: string): string | undefined {
  const target = relationTarget(col);
  if (col.relation?.db) {
    const t = title.toLowerCase();
    return target?.rows.find((r) => rowTitle(target, r).toLowerCase() === t)?.id;
  }
  return docs.findDocByTitle?.(title);
}

/** "Design, Ship" → ids of the matching docs / rows (unknown titles are dropped). */
export function relationIdsFromText(col: DbColumn, text: string): string[] {
  const ids = text
    .split(/[,;] /)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => relationIdFor(col, p))
    .filter((x): x is string => !!x);
  return [...new Set(ids)];
}

/**
 * Convert imported text to a cell value for `col`. Select / multi-select options are created as
 * needed; relation values are matched by title. Returns undefined to leave the cell unset.
 */
export function coerce(col: DbColumn, text: string): DbValue | undefined {
  const v = text.trim();
  if (!v) return undefined;
  switch (col.type) {
    case 'number': {
      // an existing number column may receive "007": keep its numeric value rather than dropping the cell
      const n = parseNumber(v) ?? (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);
      return n === null ? undefined : n;
    }
    case 'checkbox':
      return BOOL_TRUE.test(v);
    case 'date':
      return isoDate(v) ?? undefined;
    case 'select':
      return optionFor(col, v);
    case 'multi':
      return [...new Set(v.split(/[,;] ?/).map((p) => p.trim()).filter(Boolean).map((p) => optionFor(col, p)))];
    case 'priority':
      return clampPriority(v) ?? undefined;
    case 'person': {
      const ids = v
        .split(/[,;] ?/)
        .map((n) => docs.findPersonByName?.(n.trim()))
        .filter((x): x is string => !!x);
      return ids.length ? [...new Set(ids)] : undefined;
    }
    case 'relation': {
      if (isReverse(col)) return undefined;
      const ids = relationIdsFromText(col, v);
      return ids.length ? ids : undefined;
    }
    case 'formula':
    case 'rollup':
      return undefined;
    default:
      return v;
  }
}

function uniqueName(db: Database, base: string): string {
  const taken = new Set(db.columns.map((c) => c.name.toLowerCase()));
  let name = base.trim() || 'Column';
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base.trim() || 'Column'} ${i}`;
  return name;
}

/**
 * Build a database from a grid whose first row is the header. The first column becomes the
 * title; other column types are inferred from their values.
 */
export function databaseFromGrid(grid: string[][], title = ''): Database {
  const [head = [], ...body] = grid;
  const width = Math.max(head.length, ...body.map((r) => r.length), 1);
  const db: Database = { title, columns: [], rows: body.map(() => ({ id: uid(), cells: {} })), view: 'table' };
  for (let i = 0; i < width; i++) {
    const name = uniqueName(db, (head[i] ?? '').trim() || (i === 0 ? 'Title' : `Column ${i + 1}`));
    const col: DbColumn = { id: uid(), name, type: i === 0 ? 'title' : inferType(body.map((r) => r[i] ?? ''), head[i] ?? '') };
    db.columns.push(col);
    db.rows.forEach((row, r) => {
      const v = coerce(col, body[r][i] ?? '');
      if (v !== undefined) row.cells[col.id] = v;
    });
  }
  db.groupBy = db.columns.find((c) => c.type === 'select')?.id;
  return db;
}

/** Target for each imported column: an existing column id, a new column, or skip. */
export type ColumnMapping = string | '__new' | '__skip';

export function suggestMapping(db: Database, header: string[]): ColumnMapping[] {
  const used = new Set<string>();
  return header.map((h, i) => {
    const name = h.trim().toLowerCase();
    let col = db.columns.find((c) => isImportable(c) && !used.has(c.id) && c.name.toLowerCase() === name);
    // an unnamed first column usually holds titles
    if (!col && i === 0 && !name) col = db.columns.find((c) => c.type === 'title' && !used.has(c.id));
    if (col) {
      used.add(col.id);
      return col.id;
    }
    return name ? '__new' : '__skip';
  });
}

export interface ReverseLinks {
  /** the other database, holding the source column */
  ref: DbRef;
  /** source column id in that database */
  reverseOf: string;
  /** for each appended row: the rows over there that should link to it */
  links: { rowId: string; ids: string[] }[];
}

export interface AppendResult {
  added: number;
  skipped: number;
  newColumns: number;
  /** links for mirrored columns — apply to the other database with addReverseLinks */
  reverse: ReverseLinks[];
}

/** Make each listed row of `source` link to the appended row through `reverseOf`. */
export function addReverseLinks(source: Database, reverseOf: string, links: { rowId: string; ids: string[] }[]): void {
  for (const { rowId, ids } of links) {
    for (const id of ids) {
      const r = source.rows.find((x) => x.id === id);
      if (!r) continue;
      const cur = Array.isArray(r.cells[reverseOf]) ? (r.cells[reverseOf] as string[]) : [];
      if (!cur.includes(rowId)) r.cells[reverseOf] = [...cur, rowId];
    }
  }
}

/**
 * Append the body rows of `grid` (first row = header) to `db`, using `mapping` to place each
 * imported column. New columns get an inferred type. With `skipDuplicates`, rows whose title
 * already exists (or repeats within the import) are left out.
 *
 * `selfRef` identifies `db` itself: relation columns pointing back at it (and their mirrored
 * columns) are resolved in a second pass, so titles may refer to rows added by the same file.
 */
export function appendRows(
  db: Database,
  grid: string[][],
  mapping: ColumnMapping[],
  opts: { skipDuplicates?: boolean; selfRef?: DbRef } = {},
): AppendResult {
  const [head = [], ...body] = grid;
  const cols: (DbColumn | null)[] = mapping.map((m, i) => {
    if (m === '__skip') return null;
    if (m === '__new') {
      const col: DbColumn = { id: uid(), name: uniqueName(db, head[i] || `Column ${db.columns.length + 1}`), type: inferType(body.map((r) => r[i] ?? ''), head[i] ?? '') };
      db.columns.push(col);
      return col;
    }
    const col = db.columns.find((c) => c.id === m);
    return col && isImportable(col) ? col : null;
  });
  const reverse = new Map<string, ReverseLinks>();
  const self = opts.selfRef;
  const isSelf = (col: DbColumn) => !!self && col.relation?.db?.docId === self.docId && col.relation?.db?.blockId === self.blockId;
  /** links into this same database, resolved once every row exists */
  const later: { row: DbRow; col: DbColumn; text: string }[] = [];
  const titleIdx = cols.findIndex((c) => c?.type === 'title');
  const seen = new Set(db.rows.map((r) => rowTitle(db, r).trim().toLowerCase()).filter(Boolean));
  let added = 0;
  let skipped = 0;
  for (const line of body) {
    if (opts.skipDuplicates && titleIdx >= 0) {
      const t = (line[titleIdx] ?? '').trim().toLowerCase();
      if (t && seen.has(t)) {
        skipped++;
        continue;
      }
      if (t) seen.add(t);
    }
    const row: DbRow = { id: uid(), cells: {} };
    cols.forEach((col, i) => {
      if (!col) return;
      if (col.type === 'relation' && isSelf(col)) {
        if ((line[i] ?? '').trim()) later.push({ row, col, text: line[i] });
        return;
      }
      if (isReverse(col)) {
        const ids = relationIdsFromText(col, line[i] ?? '');
        if (!ids.length || !col.relation?.db) return;
        let entry = reverse.get(col.id);
        if (!entry) reverse.set(col.id, (entry = { ref: { ...col.relation.db }, reverseOf: col.relation.reverseOf!, links: [] }));
        entry.links.push({ rowId: row.id, ids });
        return;
      }
      const v = coerce(col, line[i] ?? '');
      if (v !== undefined) row.cells[col.id] = v;
    });
    db.rows.push(row);
    added++;
  }
  if (later.length) {
    // titles → row ids over the existing rows and the ones just added (first match wins)
    const byTitle = new Map<string, string>();
    for (const r of db.rows) {
      const t = rowTitle(db, r).trim().toLowerCase();
      if (t && !byTitle.has(t)) byTitle.set(t, r.id);
    }
    for (const { row, col, text } of later) {
      const ids = [
        ...new Set(
          text
            .split(/[,;] /)
            .map((p) => byTitle.get(p.trim().toLowerCase()))
            .filter((x): x is string => !!x),
        ),
      ];
      if (!ids.length) continue;
      const rev = col.relation?.reverseOf;
      if (rev) addReverseLinks(db, rev, [{ rowId: row.id, ids }]);
      else row.cells[col.id] = ids;
    }
  }
  if (!db.groupBy) db.groupBy = db.columns.find((c) => c.type === 'select')?.id;
  return { added, skipped, newColumns: mapping.filter((m) => m === '__new').length, reverse: [...reverse.values()] };
}

export function databaseGrid(db: Database): string[][] {
  return [db.columns.map((c) => c.name), ...db.rows.map((r) => db.columns.map((c) => cellText(db, r, c)))];
}

export function databaseToMd(db: Database): string {
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const [head, ...body] = databaseGrid(db);
  const lines: string[] = [];
  if (db.title) lines.push(`**${esc(db.title)}**`, '');
  lines.push('| ' + head.map(esc).join(' | ') + ' |');
  lines.push('| ' + head.map(() => '---').join(' | ') + ' |');
  for (const r of body) lines.push('| ' + r.map(esc).join(' | ') + ' |');
  return lines.join('\n');
}

export function databaseText(db: Database): string {
  return [
    db.title,
    ...db.rows.flatMap((r) => [
      ...db.columns.map((c) => cellText(db, r, c)),
      // comments and attachment names are searchable too
      ...(r.comments ?? []).map((c) => c.text),
      ...(r.attachments ?? []).map((a) => a.name),
    ]),
  ]
    .filter(Boolean)
    .join(' ');
}
