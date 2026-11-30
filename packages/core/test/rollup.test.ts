import { afterEach, describe, expect, it } from 'vitest';
import type { Database, DbRef } from '@weave/model/types';
import {
  aggregate,
  appendRows,
  cellText,
  cellValue,
  coerce,
  newDatabase,
  setDocLookup,
  setRelationTarget,
  suggestMapping,
} from '../src/database';

/** Projects (A) relate to Tasks (B); A rolls up B. */
function fixture() {
  const tasks: Database = {
    title: 'Tasks',
    view: 'table',
    columns: [
      { id: 't', name: 'Task', type: 'title' },
      { id: 'pts', name: 'Points', type: 'number' },
      { id: 'done', name: 'Done', type: 'checkbox' },
      { id: 'due', name: 'Due', type: 'date' },
      { id: 'tag', name: 'Tags', type: 'multi', options: [{ id: 'x', name: 'ui', color: '' }, { id: 'y', name: 'api', color: '' }] },
    ],
    rows: [
      { id: 'b1', cells: { t: 'Design', pts: 3, done: true, due: '2026-01-10', tag: ['x'] } },
      { id: 'b2', cells: { t: 'Build', pts: 8, done: false, due: '2026-01-20', tag: ['x', 'y'] } },
      { id: 'b3', cells: { t: 'Ship', pts: 1, done: true } },
    ],
  };
  const projects: Database = {
    title: 'Projects',
    view: 'table',
    columns: [
      { id: 'p', name: 'Project', type: 'title' },
      { id: 'rel', name: 'Tasks', type: 'relation', relation: { db: { docId: 'D2', blockId: 'B2' } } },
      { id: 'roll', name: 'Total', type: 'rollup', rollup: { relation: 'rel', prop: 'pts', fn: 'sum' } },
    ],
    rows: [
      { id: 'a1', cells: { p: 'Launch', rel: ['b1', 'b2', 'b3'] } },
      { id: 'a2', cells: { p: 'Empty', rel: [] } },
    ],
  };
  const dbs: Record<string, Database> = { B2: tasks, B1: projects };
  setDocLookup({
    title: (id) => ({ doc1: 'Spec', doc2: 'Notes' } as Record<string, string>)[id],
    database: (ref: DbRef) => dbs[ref.blockId],
    rowOf: (docId) => (docId === 'doc1' ? { db: tasks, row: tasks.rows[0] } : undefined),
    findDocByTitle: (t) => (t.toLowerCase() === 'spec' ? 'doc1' : undefined),
  });
  return { tasks, projects };
}
const roll = (db: Database, fn: string, prop: string, rowIdx = 0) => {
  db.columns[2].rollup = { relation: 'rel', prop, fn: fn as never };
  return cellValue(db, db.rows[rowIdx], db.columns[2]);
};

afterEach(() => setDocLookup({ title: () => undefined }));

describe('rollups over a related database', () => {
  it('shows linked row titles through the relation', () => {
    const { projects } = fixture();
    expect(cellText(projects, projects.rows[0], projects.columns[1])).toBe('Design, Build, Ship');
  });

  it('aggregates numbers', () => {
    const { projects } = fixture();
    expect(roll(projects, 'sum', 'pts').value).toBe(12);
    expect(roll(projects, 'average', 'pts').value).toBe(4);
    expect(roll(projects, 'median', 'pts').value).toBe(3);
    expect(roll(projects, 'min', 'pts').value).toBe(1);
    expect(roll(projects, 'max', 'pts').value).toBe(8);
    expect(roll(projects, 'range', 'pts').value).toBe(7);
    expect(roll(projects, 'sum', 'pts', 1).value).toBe(0);
    expect(roll(projects, 'average', 'pts', 1).value).toBeNull();
  });

  it('counts, checks and dates', () => {
    const { projects } = fixture();
    expect(roll(projects, 'count', '__title').value).toBe(3);
    expect(roll(projects, 'count_values', 'due').value).toBe(2);
    expect(roll(projects, 'count_empty', 'due').value).toBe(1);
    expect(roll(projects, 'count_unique', 'tag').value).toBe(2);
    expect(roll(projects, 'checked', 'done').value).toBe(2);
    expect(roll(projects, 'unchecked', 'done').value).toBe(1);
    expect(roll(projects, 'percent_checked', 'done').value).toBe(67);
    expect(cellText(projects, projects.rows[0], projects.columns[2])).toBe('67%');
    expect(roll(projects, 'earliest', 'due').value).toBe('2026-01-10');
    expect(roll(projects, 'latest', 'due').value).toBe('2026-01-20');
    expect(roll(projects, 'date_range', 'due').value).toBe(10);
  });

  it('shows original values, flattening multi-selects', () => {
    const { projects } = fixture();
    roll(projects, 'show_original', 'tag');
    expect(cellText(projects, projects.rows[0], projects.columns[2])).toBe('ui, ui, api');
  });

  it('feeds formulas and reports configuration problems', () => {
    const { projects } = fixture();
    roll(projects, 'sum', 'pts');
    projects.columns.push({ id: 'f', name: 'Big', type: 'formula', formula: 'prop("Total") > 10' });
    expect(cellValue(projects, projects.rows[0], projects.columns[3]).value).toBe(true);
    expect(roll(projects, 'sum', 'nope').error).toBe('Property not found');
    projects.columns[2].rollup = { relation: 'missing', prop: '__title', fn: 'count' };
    expect(cellValue(projects, projects.rows[0], projects.columns[2]).error).toMatch(/relation/);
  });

  it('detects rollup cycles across databases', () => {
    const { tasks, projects } = fixture();
    // tasks roll up projects which roll up tasks' rollup
    tasks.columns.push({ id: 'back', name: 'Back', type: 'relation', relation: { db: { docId: 'D1', blockId: 'B1' } } });
    tasks.columns.push({ id: 'r2', name: 'Loop', type: 'rollup', rollup: { relation: 'back', prop: 'roll', fn: 'sum' } });
    tasks.rows.forEach((r) => (r.cells.back = ['a1']));
    projects.columns[2].rollup = { relation: 'rel', prop: 'r2', fn: 'sum' };
    expect(cellValue(projects, projects.rows[0], projects.columns[2]).error).toMatch(/Circular/);
  });

  it('clears links when the relation target changes', () => {
    const { projects } = fixture();
    setRelationTarget(projects, 'rel', undefined);
    expect(projects.rows[0].cells.rel).toEqual([]);
    expect(projects.columns[2].rollup!.prop).toBe('__title');
  });
});

describe('rollups over docs', () => {
  it('reads doc titles and properties of docs that are database rows', () => {
    const { projects } = fixture();
    projects.columns[1].relation = undefined;
    projects.rows[0].cells.rel = ['doc1', 'doc2', 'deleted'];
    expect(roll(projects, 'count', '__title').value).toBe(2);
    expect(cellText(projects, projects.rows[0], projects.columns[2])).toBe('2');
    expect(roll(projects, 'sum', 'Points').value).toBe(3); // only doc1 is a row
    expect(roll(projects, 'count_empty', 'Points').value).toBe(1);
  });
});

describe('aggregate', () => {
  it('handles empty input', () => {
    expect(aggregate('count', [])).toBe(0);
    expect(aggregate('percent_checked', [])).toBeNull();
    expect(aggregate('earliest', [])).toBeNull();
    expect(aggregate('show_original', [null, '', 'a'])).toEqual(['a']);
  });
});

describe('append CSV rows', () => {
  it('suggests a mapping by column name', () => {
    const db = newDatabase();
    expect(suggestMapping(db, ['title', 'STATUS', 'Owner', ''])).toEqual([db.columns[0].id, db.columns[1].id, '__new', '__skip']);
  });

  it('appends rows, creating options and new columns', () => {
    const db = newDatabase();
    const [title, status, due] = db.columns;
    db.rows = [];
    const grid = [
      ['Title', 'Status', 'Due', 'Estimate', 'Ignored'],
      ['Write docs', 'Todo', '2026-02-01', '3', 'x'],
      ['Review', 'Blocked', 'Feb 3, 2026', '5', 'y'],
      ['Deploy', 'done', '2026/2/9', '', 'z'],
    ];
    const res = appendRows(db, grid, [title.id, status.id, due.id, '__new', '__skip']);
    expect(res).toEqual({ added: 3, skipped: 0, newColumns: 1, reverse: [] });
    expect(db.rows.map((r) => cellText(db, r, title))).toEqual(['Write docs', 'Review', 'Deploy']);
    expect(db.rows.map((r) => cellText(db, r, status))).toEqual(['Todo', 'Blocked', 'Done']);
    expect(status.options!.map((o) => o.name)).toEqual(['Todo', 'In progress', 'Done', 'Blocked']);
    expect(db.rows.map((r) => r.cells[due.id])).toEqual(['2026-02-01', '2026-02-03', '2026-02-09']);
    const est = db.columns.find((c) => c.name === 'Estimate')!;
    expect(est.type).toBe('number');
    expect(db.rows.map((r) => r.cells[est.id] ?? null)).toEqual([3, 5, null]);
  });

  it('skips duplicate titles, including repeats within the file', () => {
    const db = newDatabase();
    const title = db.columns[0];
    db.rows = [{ id: 'r', cells: { [title.id]: 'Existing' } }];
    const res = appendRows(db, [['Title'], ['existing'], ['New'], ['new'], ['']], [title.id], { skipDuplicates: true });
    expect(res.added).toBe(2); // "New" and the untitled row
    expect(res.skipped).toBe(2);
  });

  it('matches relation values by title', () => {
    const { projects, tasks } = fixture();
    const rel = projects.columns[1];
    expect(coerce(rel, 'Design, Ship, Unknown')).toEqual(['b1', 'b3']);
    rel.relation = undefined;
    expect(coerce(rel, 'spec')).toEqual(['doc1']);
    expect(coerce(tasks.columns[4], 'ui; api; ui')).toEqual(['x', 'y']);
    expect(coerce(tasks.columns[2], 'Yes')).toBe(true);
    expect(coerce(projects.columns[2], '5')).toBeUndefined(); // computed columns are never written
  });
});

import { relationIds, linkReverse, newReverseColumn, deleteColumn, isWritable, addReverseLinks } from '../src/database';

describe('two-way relations', () => {
  /** Projects.rel → Tasks rows; Tasks gets a derived reverse column. */
  function twoWay() {
    const { tasks, projects } = fixture();
    const rev = newReverseColumn(projects, { docId: 'D1', blockId: 'B1' }, 'rel', tasks);
    tasks.columns.push(rev);
    projects.columns[1].relation = { ...projects.columns[1].relation, pair: rev.id };
    return { tasks, projects, rev };
  }

  it('names the reverse column after the source database', () => {
    const { rev, tasks } = twoWay();
    expect(rev.name).toBe('Projects');
    expect(rev.relation).toEqual({ db: { docId: 'D1', blockId: 'B1' }, reverseOf: 'rel' });
    expect(isWritable(rev)).toBe(false);
    expect(tasks.rows[0].cells[rev.id]).toBeUndefined(); // derived, never stored
  });

  it('derives reverse links from the source column', () => {
    const { tasks, projects, rev } = twoWay();
    projects.rows[1].cells.rel = ['b2'];
    expect(relationIds(tasks.rows[0], rev)).toEqual(['a1']);
    expect(relationIds(tasks.rows[1], rev)).toEqual(['a1', 'a2']);
    expect(cellText(tasks, tasks.rows[1], rev)).toBe('Launch, Empty');
  });

  it('writes through the reverse side into the source', () => {
    const { tasks, projects, rev } = twoWay();
    // link Ship to Empty only (removing it from Launch)
    linkReverse(projects, 'rel', 'b3', ['a2']);
    expect(projects.rows[0].cells.rel).toEqual(['b1', 'b2']);
    expect(projects.rows[1].cells.rel).toEqual(['b3']);
    expect(relationIds(tasks.rows[2], rev)).toEqual(['a2']);
  });

  it('rolls up over the reverse side', () => {
    const { tasks, projects, rev } = twoWay();
    projects.rows[1].cells.rel = ['b1'];
    tasks.columns.push({ id: 'n', name: 'Projects count', type: 'rollup', rollup: { relation: rev.id, prop: '__title', fn: 'count' } });
    expect(cellValue(tasks, tasks.rows[0], tasks.columns.at(-1)!).value).toBe(2);
    expect(cellValue(tasks, tasks.rows[2], tasks.columns.at(-1)!).value).toBe(1);
  });

  it('is empty (not broken) once the source column is gone, and deleting the reverse clears pair', () => {
    const { tasks, projects, rev } = twoWay();
    deleteColumn(projects, 'rel');
    expect(relationIds(tasks.rows[0], rev)).toEqual([]);
    const again = twoWay();
    deleteColumn(again.tasks, again.rev.id);
    expect(again.tasks.columns.some((c) => c.id === again.rev.id)).toBe(false);
  });

  it('works for a self-relation (parent / child)', () => {
    const { tasks } = fixture();
    tasks.columns.push({ id: 'parent', name: 'Parent', type: 'relation', relation: { db: { docId: 'D2', blockId: 'B2' } } });
    const kids = newReverseColumn(tasks, { docId: 'D2', blockId: 'B2' }, 'parent', tasks);
    tasks.columns.push(kids);
    tasks.rows[1].cells.parent = ['b1'];
    tasks.rows[2].cells.parent = ['b1'];
    expect(kids.name).toBe('Tasks');
    expect(relationIds(tasks.rows[0], kids)).toEqual(['b2', 'b3']);
  });

  it('is never coerced into a stored cell value', () => {
    const { rev } = twoWay();
    expect(coerce(rev, 'Launch')).toBeUndefined();
  });

  it('accepts CSV appends: links are returned for the source database', () => {
    const { tasks, projects, rev } = twoWay();
    const title = tasks.columns[0];
    expect(suggestMapping(tasks, ['Task', 'Projects'])).toEqual(['t', rev.id]);
    const res = appendRows(tasks, [['Task', 'Projects'], ['QA', 'Launch, Empty, Nope'], ['Retro', ''], ['Hotfix', 'empty']], ['t', rev.id]);
    expect(res.added).toBe(3);
    // nothing stored on the mirrored side
    expect(tasks.rows.slice(-3).every((r) => r.cells[rev.id] === undefined)).toBe(true);
    expect(res.reverse).toHaveLength(1);
    const [rv] = res.reverse;
    expect(rv.ref).toEqual({ docId: 'D1', blockId: 'B1' });
    expect(rv.reverseOf).toBe('rel');
    const qa = tasks.rows.find((r) => r.cells[title.id] === 'QA')!;
    const hotfix = tasks.rows.find((r) => r.cells[title.id] === 'Hotfix')!;
    expect(rv.links).toEqual([
      { rowId: qa.id, ids: ['a1', 'a2'] },
      { rowId: hotfix.id, ids: ['a2'] },
    ]);
    addReverseLinks(projects, rv.reverseOf, rv.links);
    addReverseLinks(projects, rv.reverseOf, rv.links); // idempotent
    expect(projects.rows[0].cells.rel).toEqual(['b1', 'b2', 'b3', qa.id]);
    expect(projects.rows[1].cells.rel).toEqual([qa.id, hotfix.id]);
    expect(relationIds(qa, rev)).toEqual(['a1', 'a2']);
  });
});

describe('same-database CSV linking', () => {
  function selfDb() {
    const { tasks } = fixture();
    tasks.columns.push({ id: 'parent', name: 'Parent', type: 'relation', relation: { db: { docId: 'D2', blockId: 'B2' } } });
    tasks.columns.push({ id: 'kids', name: 'Subtasks', type: 'relation', relation: { db: { docId: 'D2', blockId: 'B2' }, reverseOf: 'parent' } });
    return tasks;
  }
  const self = { docId: 'D2', blockId: 'B2' };
  const titleOf = (db: Database, id: string) => db.rows.find((r) => r.id === id)!.cells.t;

  it('links to rows added by the same file (forward references too)', () => {
    const tasks = selfDb();
    appendRows(tasks, [['Task', 'Parent'], ['Child A', 'Epic'], ['Epic', 'Design'], ['Child B', 'epic, Missing']], ['t', 'parent'], { selfRef: self });
    const by = (t: string) => tasks.rows.find((r) => r.cells.t === t)!;
    expect((by('Child A').cells.parent as string[]).map((id) => titleOf(tasks, id))).toEqual(['Epic']);
    expect((by('Epic').cells.parent as string[]).map((id) => titleOf(tasks, id))).toEqual(['Design']);
    expect((by('Child B').cells.parent as string[]).map((id) => titleOf(tasks, id))).toEqual(['Epic']);
  });

  it('fills a mirrored column of the same database by writing the source column', () => {
    const tasks = selfDb();
    const res = appendRows(tasks, [['Task', 'Subtasks'], ['Epic', 'Step 1, Step 2, Design'], ['Step 1', ''], ['Step 2', '']], ['t', 'kids'], { selfRef: self });
    expect(res.reverse).toEqual([]); // handled inside, nothing left for another database
    const by = (t: string) => tasks.rows.find((r) => r.cells.t === t)!;
    const epic = by('Epic');
    for (const t of ['Step 1', 'Step 2', 'Design']) expect(by(t).cells.parent).toEqual([epic.id]);
    expect(relationIds(epic, tasks.columns.find((c) => c.id === 'kids')!).map((id) => titleOf(tasks, id))).toEqual(['Design', 'Step 1', 'Step 2']);
  });

  it('without selfRef, falls back to existing rows only', () => {
    const tasks = selfDb();
    appendRows(tasks, [['Task', 'Parent'], ['Child', 'Epic'], ['Epic', ''], ['Other', 'Design']], ['t', 'parent']);
    const by = (t: string) => tasks.rows.find((r) => r.cells.t === t)!;
    expect(by('Child').cells.parent).toBeUndefined();
    expect(by('Other').cells.parent).toEqual(['b1']);
  });

  it('with skipped duplicates, links resolve to the existing row', () => {
    const tasks = selfDb();
    appendRows(tasks, [['Task', 'Parent'], ['Design', ''], ['Sub', 'Design']], ['t', 'parent'], { selfRef: self, skipDuplicates: true });
    expect(tasks.rows.filter((r) => r.cells.t === 'Design')).toHaveLength(1);
    expect(tasks.rows.find((r) => r.cells.t === 'Sub')!.cells.parent).toEqual(['b1']);
  });
});
