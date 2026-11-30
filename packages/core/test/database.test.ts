import { describe, expect, it } from 'vitest';
import type { Database } from '@weave/model/types';
import {
  changeColumnType,
  databaseToMd,
  displayValue,
  kanbanGroups,
  moveCard,
  newDatabase,
  visibleRows,
} from '../src/database';

function sample(): Database {
  const db = newDatabase('kanban');
  const [title, status, due] = db.columns;
  const [todo, doing, done] = status.options!;
  db.columns.push({ id: 'pts', name: 'Points', type: 'number' });
  db.rows = [
    { id: 'a', cells: { [title.id]: 'Write spec', [status.id]: todo.id, [due.id]: '2026-12-01', pts: 3 } },
    { id: 'b', cells: { [title.id]: 'Build it', [status.id]: doing.id, pts: 8 } },
    { id: 'c', cells: { [title.id]: 'Ship', [status.id]: done.id, pts: 1 } },
    { id: 'd', cells: { [title.id]: 'Unsorted idea', [status.id]: null } },
  ];
  return db;
}

describe('database', () => {
  it('creates a table with title, status and due columns', () => {
    const db = newDatabase();
    expect(db.columns.map((c) => c.type)).toEqual(['title', 'select', 'date']);
    expect(db.rows).toHaveLength(3);
    expect(db.groupBy).toBe(db.columns[1].id);
  });

  it('groups rows into kanban lanes, with a lane for empty values', () => {
    const db = sample();
    const groups = kanbanGroups(db, db.rows)!;
    expect(groups.map((g) => [g.name, g.rows.map((r) => r.id)])).toEqual([
      ['No Status', ['d']],
      ['Todo', ['a']],
      ['In progress', ['b']],
      ['Done', ['c']],
    ]);
  });

  it('groups by a number column, one lane per value in numeric order', () => {
    const db = sample();
    db.groupBy = 'pts';
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.key, x.rows.map((r) => r.id)])).toEqual([
      [null, ['d']],
      ['1', ['c']],
      ['3', ['a']],
      ['8', ['b']],
    ]);
    moveCard(db, 'c', '8', null, '1');
    expect(db.rows.find((r) => r.id === 'c')!.cells.pts).toBe(8);
    moveCard(db, 'a', null, null, '3');
    expect(db.rows.find((r) => r.id === 'a')!.cells.pts).toBeNull();
  });

  it('only the title column cannot group', () => {
    const db = sample();
    db.groupBy = db.columns[0].id;
    expect(kanbanGroups(db, db.rows)).toBeNull();
  });

  it('moves a card between lanes and reorders it', () => {
    const db = sample();
    const status = db.columns[1];
    const done = status.options![2];
    moveCard(db, 'a', done.id, 'c');
    expect(db.rows.find((r) => r.id === 'a')!.cells[status.id]).toBe(done.id);
    expect(db.rows.map((r) => r.id)).toEqual(['b', 'a', 'c', 'd']);
    moveCard(db, 'b', null, null);
    expect(db.rows.map((r) => r.id)).toEqual(['a', 'c', 'd', 'b']);
    expect(db.rows[3].cells[status.id]).toBeNull();
  });

  it('sorts with empty values last and filters by any column', () => {
    const db = sample();
    // legacy db.sort applies to the table view
    db.sort = { col: 'pts', dir: 'desc' };
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['b', 'a', 'c', 'd']);
    db.sort = { col: 'pts', dir: 'asc' };
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(visibleRows(db, 'progress', 'table').map((r) => r.id)).toEqual(['b']);
  });

  it('converts select → text → select keeping meaning', () => {
    const db = sample();
    const status = db.columns[1];
    changeColumnType(db, status.id, 'text');
    expect(db.rows.map((r) => r.cells[status.id])).toEqual(['Todo', 'In progress', 'Done', null]);
    expect(status.options).toBeUndefined();
    changeColumnType(db, status.id, 'select');
    expect(status.options!.map((o) => o.name)).toEqual(['Todo', 'In progress', 'Done']);
    expect(displayValue(status, db.rows[1].cells[status.id])).toBe('In progress');
  });

  it('converts text to number and multi-select', () => {
    const db = sample();
    db.columns.push({ id: 'n', name: 'N', type: 'text' });
    db.rows[0].cells.n = '42';
    db.rows[1].cells.n = 'abc';
    changeColumnType(db, 'n', 'number');
    expect(db.rows.map((r) => r.cells.n)).toEqual([42, null, null, null]);
    changeColumnType(db, 'n', 'multi');
    expect(displayValue(db.columns.find((c) => c.id === 'n')!, db.rows[0].cells.n)).toBe('42');
  });

  it('never changes the title column type', () => {
    const db = sample();
    changeColumnType(db, db.columns[0].id, 'number');
    expect(db.columns[0].type).toBe('title');
  });

  it('exports to a markdown table', () => {
    const db = sample();
    db.title = 'Plan';
    const md = databaseToMd(db);
    expect(md).toContain('**Plan**');
    expect(md).toContain('| Title | Status | Due | Points |');
    expect(md).toContain('| Write spec | Todo | 2026-12-01 | 3 |');
    expect(md).toContain('| Unsorted idea |  |  |  |');
  });
});

import { laneValue, cellText, cellValue, databaseFromGrid, editView, viewSettings, visibleColumns, setDocLookup, rowTitle, databaseGrid } from '../src/database';

describe('database: filters & views', () => {
  it('filters with conditions per view, combined with and / or', () => {
    const db = sample();
    const status = db.columns[1];
    const [todo] = status.options!;
    editView(db, 'table', (v) => {
      v.filters = [
        { id: 'f1', col: 'pts', op: 'gte', value: 3 },
        { id: 'f2', col: status.id, op: 'is', value: todo.id },
      ];
    });
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['a']);
    editView(db, 'table', (v) => void (v.filterMode = 'or'));
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['a', 'b']);
    // the kanban view keeps its own (empty) filters
    expect(visibleRows(db, '', 'kanban')).toHaveLength(4);
  });

  it('supports empty / text / date conditions and ignores incomplete filters', () => {
    const db = sample();
    const [title, , due] = db.columns;
    editView(db, 'kanban', (v) => void (v.filters = [{ id: 'x', col: due.id, op: 'empty' }]));
    expect(visibleRows(db, '', 'kanban').map((r) => r.id)).toEqual(['b', 'c', 'd']);
    editView(db, 'kanban', (v) => void (v.filters = [{ id: 'x', col: title.id, op: 'not_contains', value: 'build' }]));
    expect(visibleRows(db, '', 'kanban').map((r) => r.id)).toEqual(['a', 'c', 'd']);
    editView(db, 'kanban', (v) => void (v.filters = [{ id: 'x', col: due.id, op: 'before', value: '2027-01-01' }]));
    expect(visibleRows(db, '', 'kanban').map((r) => r.id)).toEqual(['a']);
    editView(db, 'kanban', (v) => void (v.filters = [{ id: 'x', col: title.id, op: 'contains' }]));
    expect(visibleRows(db, '', 'kanban')).toHaveLength(4);
  });

  it('keeps hidden columns and widths per view, migrating the legacy sort', () => {
    const db = sample();
    db.sort = { col: 'pts', dir: 'asc' };
    expect(viewSettings(db, 'table').sort).toEqual({ col: 'pts', dir: 'asc' });
    editView(db, 'table', (v) => {
      v.hidden = ['pts'];
      v.widths = { pts: 90 };
    });
    expect(db.sort).toBeUndefined();
    expect(viewSettings(db, 'table').sort).toEqual({ col: 'pts', dir: 'asc' });
    expect(visibleColumns(db, 'table').map((c) => c.name)).toEqual(['Title', 'Status', 'Due']);
    expect(visibleColumns(db, 'kanban').map((c) => c.name)).toContain('Points');
  });
});

describe('database: formula & relation columns', () => {
  it('computes formulas referencing other columns, including other formulas', () => {
    const db = sample();
    db.columns.push({ id: 'f', name: 'Double', type: 'formula', formula: 'prop("Points") * 2' });
    db.columns.push({ id: 'g', name: 'Label', type: 'formula', formula: 'concat(prop("Title"), ": ", prop("Double"), " / ", prop("Status"))' });
    expect(cellText(db, db.rows[0], db.columns.find((c) => c.id === 'g')!)).toBe('Write spec: 6 / Todo');
    db.columns.find((c) => c.id === 'f')!.formula = 'prop("Label")';
    expect(cellValue(db, db.rows[0], db.columns.find((c) => c.id === 'f')!).error).toMatch(/Circular/);
  });

  it('sorts and filters on formula results', () => {
    const db = sample();
    db.columns.push({ id: 'f', name: 'Neg', type: 'formula', formula: '0 - prop("Points")' });
    editView(db, 'table', (v) => {
      v.sort = { col: 'f', dir: 'asc' };
      v.filters = [{ id: 'x', col: 'f', op: 'lt', value: -2 }];
    });
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('resolves relation titles and row-doc titles through the doc lookup', () => {
    const titles: Record<string, string> = { d1: 'Spec doc', d2: '', row: 'Renamed in doc' };
    setDocLookup({ title: (id) => titles[id] });
    const db = sample();
    db.columns.push({ id: 'rel', name: 'Docs', type: 'relation' });
    db.rows[0].cells.rel = ['d1', 'd2', 'gone'];
    db.rows[1].docId = 'row';
    expect(cellText(db, db.rows[0], db.columns.find((c) => c.id === 'rel')!)).toBe('Spec doc, Untitled');
    expect(rowTitle(db, db.rows[1])).toBe('Renamed in doc');
    editView(db, 'table', (v) => void (v.filters = [{ id: 'x', col: 'rel', op: 'contains', value: 'spec' }]));
    expect(visibleRows(db, '', 'table').map((r) => r.id)).toEqual(['a']);
    setDocLookup({ title: () => undefined });
  });

  it('converting a column to formula drops stored values; back to text keeps results', () => {
    const db = sample();
    changeColumnType(db, 'pts', 'formula');
    expect(db.rows[0].cells.pts).toBeUndefined();
    db.columns.find((c) => c.id === 'pts')!.formula = '40 + 2';
    changeColumnType(db, 'pts', 'text');
    expect(db.rows[0].cells.pts).toBe('42');
  });
});

describe('database: kanban grouping', () => {
  it('groups by multi-select (card in every matching lane) and swaps options on move', () => {
    const db = sample();
    db.columns.push({ id: 'tags', name: 'Tags', type: 'multi', options: [{ id: 'x', name: 'X', color: '#000' }, { id: 'y', name: 'Y', color: '#000' }] });
    db.rows[0].cells.tags = ['x', 'y'];
    db.rows[1].cells.tags = ['y'];
    db.groupBy = 'tags';
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.key, x.rows.map((r) => r.id)])).toEqual([
      [null, ['c', 'd']],
      ['x', ['a']],
      ['y', ['a', 'b']],
    ]);
    moveCard(db, 'b', 'x', null, 'y');
    expect(db.rows.find((r) => r.id === 'b')!.cells.tags).toEqual(['x']);
    moveCard(db, 'a', 'x', null, 'y'); // already in x: just drops y
    expect(db.rows.find((r) => r.id === 'a')!.cells.tags).toEqual(['x']);
    moveCard(db, 'a', null, null, 'x');
    expect(db.rows.find((r) => r.id === 'a')!.cells.tags).toEqual([]);
  });

  it('groups by checkbox', () => {
    const db = sample();
    db.columns.push({ id: 'ok', name: 'Done', type: 'checkbox' });
    db.rows[2].cells.ok = true;
    db.groupBy = 'ok';
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.key, x.rows.length])).toEqual([['false', 3], ['true', 1]]);
    moveCard(db, 'a', 'true', null, 'false');
    expect(db.rows.find((r) => r.id === 'a')!.cells.ok).toBe(true);
  });
});

describe('database: import', () => {
  it('infers column types from a grid', () => {
    const db = databaseFromGrid([
      ['Task', 'Points', 'Due', 'Status', 'Done', 'Tags', 'Notes'],
      ['A', '3', '2026-01-02', 'Todo', 'yes', 'ui, api', 'long free text one'],
      ['B', '5.5', '2026-02-03', 'Done', 'no', 'api', 'another note'],
      ['C', '', '', 'Todo', 'no', '', 'third'],
      ['D', '1,000', '2026-03-04', 'Done', 'yes', 'ui', 'fourth'],
    ], 'Imported');
    expect(db.title).toBe('Imported');
    expect(db.columns.map((c) => c.type)).toEqual(['title', 'number', 'date', 'select', 'checkbox', 'multi', 'text']);
    expect(db.rows[3].cells[db.columns[1].id]).toBe(1000);
    expect(cellText(db, db.rows[0], db.columns[5])).toBe('ui, api');
    expect(db.groupBy).toBe(db.columns[3].id);
    // export grid round-trips the values
    expect(databaseGrid(db)[1]).toEqual(['A', '3', '2026-01-02', 'Todo', '✓', 'ui, api', 'long free text one']);
  });

  it('names blank and duplicate headers', () => {
    const db = databaseFromGrid([['', 'x', 'x'], ['1', '2', '3']]);
    expect(db.columns.map((c) => c.name)).toEqual(['Title', 'x', 'x 2']);
  });
});

describe('kanban grouping by any column', () => {
  it('groups by date chronologically, with readable lane names', () => {
    const db = sample();
    const due = db.columns[2];
    db.rows[1].cells[due.id] = '2026-01-15';
    db.rows[2].cells[due.id] = '2026-12-01';
    db.groupBy = due.id;
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => x.key)).toEqual([null, '2026-01-15', '2026-12-01']);
    expect(g[1].name).not.toBe('2026-01-15'); // formatted, e.g. "Jan 15, 2026"
    expect(g[1].name).toMatch(/2026/);
    moveCard(db, 'd', '2026-01-15', null, null);
    expect(db.rows.find((r) => r.id === 'd')!.cells[due.id]).toBe('2026-01-15');
  });

  it('groups by text, alphabetically, and dragging sets the text', () => {
    const db = sample();
    db.columns.push({ id: 'own', name: 'Owner', type: 'text' });
    db.rows[0].cells.own = 'Bo';
    db.rows[1].cells.own = 'Ann';
    db.rows[2].cells.own = 'Bo';
    db.groupBy = 'own';
    expect(kanbanGroups(db, db.rows)!.map((x) => [x.key, x.rows.length])).toEqual([[null, 1], ['Ann', 1], ['Bo', 2]]);
    moveCard(db, 'd', 'Ann', null, null);
    expect(db.rows.find((r) => r.id === 'd')!.cells.own).toBe('Ann');
  });

  it('groups by a relation, a card appearing in every linked lane', () => {
    setDocLookup({ title: (id) => ({ d1: 'Spec', d2: 'Brief' } as Record<string, string>)[id] });
    const db = sample();
    db.columns.push({ id: 'rel', name: 'Docs', type: 'relation' });
    db.rows[0].cells.rel = ['d1', 'd2'];
    db.rows[1].cells.rel = ['d1', 'gone'];
    db.groupBy = 'rel';
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.name, x.rows.map((r) => r.id)])).toEqual([
      ['No Docs', ['c', 'd']],
      ['Brief', ['a']],
      ['Spec', ['a', 'b']],
    ]);
    moveCard(db, 'b', 'd2', null, 'd1');
    expect(db.rows.find((r) => r.id === 'b')!.cells.rel).toEqual(['gone', 'd2']);
    setDocLookup({ title: () => undefined });
  });

  it('groups by a formula; cards can be reordered but not moved between lanes', () => {
    const db = sample();
    db.columns.push({ id: 'size', name: 'Size', type: 'formula', formula: 'if(prop("Points") > 4, "big", "small")' });
    db.groupBy = 'size';
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.key, x.rows.map((r) => r.id)])).toEqual([
      [null, []],
      ['big', ['b']],
      ['small', ['a', 'c', 'd']],
    ]);
    const before = JSON.stringify(db.rows);
    moveCard(db, 'a', 'big', null, 'small'); // across lanes: ignored
    expect(JSON.stringify(db.rows)).toBe(before);
    moveCard(db, 'd', 'small', 'a', 'small'); // within the lane: reordered
    expect(db.rows.map((r) => r.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(laneValue(db.columns.find((c) => c.id === 'size')!, 'big')).toBeUndefined();
  });
});

import { addLane, removeLane, normalizeLaneKey, deleteColumn } from '../src/database';

describe('hand-made kanban lanes', () => {
  it('normalises typed lane values per column type', () => {
    const db = sample();
    const num = db.columns.find((c) => c.id === 'pts')!;
    expect(normalizeLaneKey(num, ' 3.0 ')).toBe('3');
    expect(normalizeLaneKey(num, '1,000')).toBe('1000');
    expect(normalizeLaneKey(num, 'abc')).toBeNull();
    expect(normalizeLaneKey(db.columns[2], '2026-02-30x')).toBeNull();
    expect(normalizeLaneKey(db.columns[2], '2026-03-01')).toBe('2026-03-01');
    expect(normalizeLaneKey(db.columns[1], 'x')).toBeNull(); // select columns use options instead
  });

  it('keeps empty lanes for number groupings, in order, and drags into them', () => {
    const db = sample();
    db.groupBy = 'pts';
    expect(addLane(db, 'pts', '5')).toBe(true);
    expect(addLane(db, 'pts', '5.0')).toBe(false); // same lane
    expect(addLane(db, 'pts', '3')).toBe(false); // exists from a card's value
    expect(addLane(db, 'pts', 'nope')).toBe(false);
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.key, x.rows.length, !!x.custom])).toEqual([
      [null, 1, false],
      ['1', 1, false],
      ['3', 1, false],
      ['5', 0, true],
      ['8', 1, false],
    ]);
    moveCard(db, 'd', '5', null, null);
    expect(db.rows.find((r) => r.id === 'd')!.cells.pts).toBe(5);
    expect(laneValue(db.columns.find((c) => c.id === 'pts')!, '5')).toBe(5);
  });

  it('a lane stays after its last card leaves, until removed', () => {
    const db = sample();
    db.columns.push({ id: 'own', name: 'Owner', type: 'text' });
    db.groupBy = 'own';
    addLane(db, 'own', 'Ann');
    moveCard(db, 'a', 'Ann', null, null);
    moveCard(db, 'a', null, null, 'Ann');
    expect(kanbanGroups(db, db.rows)!.map((x) => x.key)).toEqual([null, 'Ann']);
    removeLane(db, 'own', 'Ann');
    expect(kanbanGroups(db, db.rows)!.map((x) => x.key)).toEqual([null]);
    expect(db.views?.kanban?.lanes?.own).toBeUndefined();
  });

  it('lanes belong to their column and are cleared on type change or delete', () => {
    const db = sample();
    const due = db.columns[2];
    addLane(db, due.id, '2027-01-01');
    addLane(db, 'pts', '42');
    db.groupBy = due.id;
    expect(kanbanGroups(db, db.rows)!.map((x) => x.key)).toContain('2027-01-01');
    db.groupBy = 'pts';
    expect(kanbanGroups(db, db.rows)!.map((x) => x.key)).toContain('42');
    expect(kanbanGroups(db, db.rows)!.map((x) => x.key)).not.toContain('2027-01-01');
    changeColumnType(db, due.id, 'text');
    expect(db.views?.kanban?.lanes?.[due.id]).toBeUndefined();
    deleteColumn(db, 'pts');
    expect(db.views?.kanban?.lanes?.pts).toBeUndefined();
  });
});

import { moveLane, resetLaneOrder, setRelationTarget } from '../src/database';

describe('lane order and relation lanes', () => {
  it('reorders lanes, including the "no value" lane, per column', () => {
    const db = sample();
    const status = db.columns[1];
    const [todo, doing, done] = status.options!;
    db.groupBy = status.id;
    const keys = () => kanbanGroups(db, db.rows)!.map((g) => g.key);
    expect(keys()).toEqual([null, todo.id, doing.id, done.id]);
    moveLane(db, status.id, done.id, todo.id); // before Todo
    expect(keys()).toEqual([null, done.id, todo.id, doing.id]);
    moveLane(db, status.id, null, doing.id, true); // "no value" after In progress
    expect(keys()).toEqual([done.id, todo.id, doing.id, null]);
    // column options are untouched: order is a view setting
    expect(status.options!.map((o) => o.name)).toEqual(['Todo', 'In progress', 'Done']);
    // another column's order is independent
    db.groupBy = 'pts';
    expect(kanbanGroups(db, db.rows)!.map((g) => g.key)).toEqual([null, '1', '3', '8']);
    db.groupBy = status.id;
    resetLaneOrder(db, status.id);
    expect(keys()).toEqual([null, todo.id, doing.id, done.id]);
  });

  it('puts lanes that appear later after the ordered ones', () => {
    const db = sample();
    db.groupBy = 'pts';
    moveLane(db, 'pts', '8', '1'); // 8 first
    expect(kanbanGroups(db, db.rows)!.map((g) => g.key)).toEqual([null, '8', '1', '3']);
    db.rows[3].cells.pts = 2; // new value → new lane, after the ordered ones ("no value" lane is hidden by the UI when empty)
    expect(kanbanGroups(db, db.rows)!.map((g) => g.key)).toEqual([null, '8', '1', '3', '2']);
  });

  it('adds empty lanes for relation groups (docs and rows) and drags into them', () => {
    setDocLookup({ title: (id) => ({ d1: 'Spec', d2: 'Brief' } as Record<string, string>)[id] });
    const db = sample();
    db.columns.push({ id: 'rel', name: 'Docs', type: 'relation' });
    db.rows[0].cells.rel = ['d1'];
    db.groupBy = 'rel';
    expect(addLane(db, 'rel', 'd2')).toBe(true);
    expect(addLane(db, 'rel', 'd1')).toBe(false); // already a lane
    expect(addLane(db, 'rel', 'missing')).toBe(false); // not a doc
    const g = kanbanGroups(db, db.rows)!;
    expect(g.map((x) => [x.name, x.rows.length, !!x.custom])).toEqual([
      ['No Docs', 3, false],
      ['Brief', 0, true],
      ['Spec', 1, false],
    ]);
    moveCard(db, 'b', 'd2', null, null);
    expect(db.rows.find((r) => r.id === 'b')!.cells.rel).toEqual(['d2']);
    // a lane for a deleted doc disappears
    setDocLookup({ title: (id) => ({ d1: 'Spec' } as Record<string, string>)[id] });
    expect(kanbanGroups(db, db.rows)!.map((x) => x.name)).not.toContain('Brief');
    setDocLookup({ title: () => undefined });
  });

  it('relation lanes for rows of another database; none for mirrored columns', () => {
    const tasks = sample();
    const projects = newDatabase();
    projects.rows[0].cells[projects.columns[0].id] = 'Launch';
    setDocLookup({ title: () => undefined, database: () => projects });
    tasks.columns.push({ id: 'proj', name: 'Project', type: 'relation', relation: { db: { docId: 'P', blockId: 'PB' } } });
    tasks.groupBy = 'proj';
    expect(addLane(tasks, 'proj', projects.rows[0].id)).toBe(true);
    expect(kanbanGroups(tasks, tasks.rows)!.map((x) => x.name)).toEqual(['No Project', 'Launch']);
    tasks.columns.push({ id: 'mirror', name: 'Mirror', type: 'relation', relation: { db: { docId: 'P', blockId: 'PB' }, reverseOf: 'x' } });
    expect(addLane(tasks, 'mirror', projects.rows[1].id)).toBe(false);
    // retargeting the relation clears its lanes and order
    moveLane(tasks, 'proj', null, projects.rows[0].id, true);
    setRelationTarget(tasks, 'proj', undefined);
    expect(tasks.views?.kanban?.lanes?.proj).toBeUndefined();
    expect(tasks.views?.kanban?.laneOrder?.proj).toBeUndefined();
    setDocLookup({ title: () => undefined });
  });
});
