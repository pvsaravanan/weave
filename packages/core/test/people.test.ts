import { afterEach, describe, expect, it } from 'vitest';
import type { Database, Person } from '@weave/model/types';
import {
  cellText, cellValue, changeColumnType, clampPriority, coerce, databaseFromGrid, editView,
  kanbanGroups, laneValue, moveCard, normalizeLaneKey, priorityColor, setDocLookup, visibleRows,
} from '../src/database';

const people: Person[] = [
  { id: 'p1', name: 'Ann Lee', color: '#e5484d' },
  { id: 'p2', name: 'Bo Park', color: '#3e63dd' },
  { id: 'p3', name: 'Cy Diaz', color: '#30a46c' },
];
setDocLookup({
  title: () => undefined,
  person: (id) => people.find((p) => p.id === id),
  findPersonByName: (n) => people.find((p) => p.name.toLowerCase() === n.trim().toLowerCase())?.id,
});
afterEach(() =>
  setDocLookup({
    title: () => undefined,
    person: (id) => people.find((p) => p.id === id),
    findPersonByName: (n) => people.find((p) => p.name.toLowerCase() === n.trim().toLowerCase())?.id,
  }),
);

function db(): Database {
  return {
    title: 'T', view: 'kanban',
    columns: [
      { id: 't', name: 'Task', type: 'title' },
      { id: 'who', name: 'Assignees', type: 'person' },
      { id: 'pr', name: 'Priority', type: 'priority' },
    ],
    rows: [
      { id: 'a', cells: { t: 'A', who: ['p1', 'p2'], pr: 8 } },
      { id: 'b', cells: { t: 'B', who: ['p2'], pr: 3 } },
      { id: 'c', cells: { t: 'C', who: ['gone'], pr: null } },
      { id: 'd', cells: { t: 'D', pr: 8 } },
    ],
  };
}

describe('person columns', () => {
  it('show names and feed formulas, ignoring unknown people', () => {
    const d = db();
    const who = d.columns[1];
    expect(cellText(d, d.rows[0], who)).toBe('Ann Lee, Bo Park');
    expect(cellValue(d, d.rows[0], who).value).toEqual(['Ann Lee', 'Bo Park']);
    expect(cellText(d, d.rows[2], who)).toBe('');
  });

  it('filter with contains / empty', () => {
    const d = db();
    editView(d, 'kanban', (v) => void (v.filters = [{ id: 'f', col: 'who', op: 'contains', value: 'p2' }]));
    expect(visibleRows(d, '', 'kanban').map((r) => r.id)).toEqual(['a', 'b']);
    editView(d, 'kanban', (v) => void (v.filters = [{ id: 'f', col: 'who', op: 'empty' }]));
    expect(visibleRows(d, '', 'kanban').map((r) => r.id)).toEqual(['c', 'd']);
  });

  it('group into one lane per person; moving swaps the person', () => {
    const d = db();
    d.groupBy = 'who';
    expect(kanbanGroups(d, d.rows)!.map((g) => [g.name, g.rows.map((r) => r.id), g.color])).toEqual([
      ['No Assignees', ['c', 'd'], 'var(--text-3)'],
      ['Ann Lee', ['a'], '#e5484d'],
      ['Bo Park', ['a', 'b'], '#3e63dd'],
    ]);
    moveCard(d, 'b', 'p3', null, 'p2');
    expect(d.rows.find((r) => r.id === 'b')!.cells.who).toEqual(['p3']);
    expect(laneValue(d.columns[1], 'p1')).toEqual(['p1']);
  });

  it('CSV values match people by name; type changes keep names', () => {
    const d = db();
    expect(coerce(d.columns[1], 'bo park; Ann Lee, Nobody')).toEqual(['p2', 'p1']);
    d.columns.push({ id: 'txt', name: 'Owner', type: 'text' });
    d.rows[0].cells.txt = 'Cy Diaz';
    changeColumnType(d, 'txt', 'person');
    expect(d.rows[0].cells.txt).toEqual(['p3']);
    changeColumnType(d, 'who', 'text');
    expect(d.rows[0].cells.who).toBe('Ann Lee, Bo Park');
  });
});

describe('priority columns', () => {
  it('clamp to whole numbers 1–10 and pick a badge color', () => {
    expect([clampPriority(0), clampPriority(4.6), clampPriority('12'), clampPriority('x')]).toEqual([1, 5, 10, null]);
    expect([priorityColor(9), priorityColor(6), priorityColor(4), priorityColor(1)]).toEqual(['#e5484d', '#f76b15', '#e2a400', '#30a46c']);
    const d = db();
    expect(coerce(d.columns[2], '7')).toBe(7);
    expect(normalizeLaneKey(d.columns[2], '11')).toBeNull();
    expect(normalizeLaneKey(d.columns[2], '9')).toBe('9');
  });

  it('group highest first with badge colors; sort and filter as numbers', () => {
    const d = db();
    d.groupBy = 'pr';
    expect(kanbanGroups(d, d.rows)!.map((g) => [g.key, g.rows.map((r) => r.id), g.color])).toEqual([
      [null, ['c'], 'var(--text-3)'],
      ['8', ['a', 'd'], '#e5484d'],
      ['3', ['b'], '#30a46c'],
    ]);
    moveCard(d, 'b', '8', null, '3');
    expect(d.rows.find((r) => r.id === 'b')!.cells.pr).toBe(8);
    editView(d, 'table', (v) => {
      v.sort = { col: 'pr', dir: 'desc' };
      v.filters = [{ id: 'f', col: 'pr', op: 'gte', value: 5 }];
    });
    expect(visibleRows(d, '', 'table').map((r) => r.id)).toEqual(['a', 'd', 'b']);
  });

  it('a CSV "Priority" column of 1–10 is detected', () => {
    const imported = databaseFromGrid([['Task', 'Priority', 'Points'], ['A', '8', '8'], ['B', '3', '13'], ['C', '10', '2']]);
    expect(imported.columns.map((c) => c.type)).toEqual(['title', 'priority', 'number']);
    expect(imported.rows.map((r) => r.cells[imported.columns[1].id])).toEqual([8, 3, 10]);
  });
});
