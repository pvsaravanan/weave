import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore } = await import('@weave/store/store');
const { createFeatureTour } = await import('../src/onboarding/featureTour');
const { cellText, cellValue, kanbanGroups, visibleRows, rowTitle, viewSettings, ROLLUP_FNS } = await import('@weave/core/database');
const { FUNCTIONS } = await import('@weave/core/formula');
const { docLinksTo } = await import('../src/components/hooks');
const { docToMd } = await import('@weave/core/markdown');
import type { Database } from '@weave/model/types';

describe('feature tour doc', () => {
  let wid: string;
  beforeEach(() => {
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    wid = useStore.getState().createWorkspace('W');
  });

  function dbs(tourId: string): { tasks: Database; projects: Database } {
    const note = useStore.getState().docs[tourId].elements.find((e) => e.type === 'note' && e.inPage)!;
    const blocks = note.type === 'note' ? note.blocks.filter((b) => b.type === 'database') : [];
    return { tasks: blocks[0].db!, projects: blocks[1].db! };
  }

  it('creates the tour, its companion docs, tags, collection, favorite and journal', () => {
    const id = createFeatureTour(wid);
    const s = useStore.getState();
    const tour = s.docs[id];
    expect(tour.title).toBe('Weave feature tour');
    expect(tour.favorite).toBe(true);
    expect(tour.tags.map((t) => s.tags[t].name).sort()).toEqual(['Feature tour', 'Sample']);
    const titles = Object.values(s.docs).map((d) => d.title);
    expect(titles).toEqual(expect.arrayContaining(['Kickoff meeting notes', 'Design onboarding flow']));
    const samples = Object.values(s.collections).find((c) => c.name === 'Samples')!;
    expect(samples.docIds).toContain(id);
    const journal = Object.values(s.docs).find((d) => d.journal)!;
    expect(docLinksTo(journal, id)).toBe(true);
    // two-way doc links → backlinks on both sides
    const notes = Object.values(s.docs).find((d) => d.title === 'Kickoff meeting notes')!;
    expect(docLinksTo(notes, id)).toBe(true);
    expect(docLinksTo(tour, notes.id)).toBe(true);
  });

  it('covers every block type and a full whiteboard scene', () => {
    const id = createFeatureTour(wid); // (create first: getState() must be read afterwards)
    const tour = useStore.getState().docs[id];
    const note = tour.elements.find((e) => e.type === 'note' && e.inPage)!;
    const types = new Set(note.type === 'note' ? note.blocks.map((b) => b.type) : []);
    for (const t of ['paragraph', 'h2', 'h3', 'bulleted', 'numbered', 'todo', 'quote', 'callout', 'code', 'divider', 'image', 'table', 'linked', 'database'])
      expect(types.has(t as never)).toBe(true);
    const els = new Set(tour.elements.map((e) => e.type));
    for (const t of ['note', 'shape', 'connector', 'frame', 'brush', 'text', 'image']) expect(els.has(t as never)).toBe(true);
    expect(tour.elements.filter((e) => e.type === 'note' && !e.inPage)).toHaveLength(1); // canvas-only note
    expect(docToMd(tour).length).toBeGreaterThan(1000);
  });

  it('has working databases: formulas, rollups, two-way and self relations, row doc', () => {
    const id = createFeatureTour(wid);
    const { tasks, projects } = dbs(id);
    // nothing computed is broken
    for (const db of [tasks, projects])
      for (const row of db.rows)
        for (const col of db.columns) expect(cellValue(db, row, col).error, `${db.title}.${col.name}`).toBeUndefined();

    const t = (title: string) => tasks.rows.find((r) => rowTitle(tasks, r) === title)!;
    const col = (db: Database, name: string) => db.columns.find((c) => c.name === name)!;
    expect(cellText(tasks, t('Design onboarding flow'), col(tasks, 'Project'))).toBe('Onboarding revamp');
    expect(cellText(tasks, t('Design onboarding flow'), col(tasks, 'Subtasks'))).toBe('Wireframes, Write welcome copy');
    expect(cellText(tasks, t('Wireframes'), col(tasks, 'Parent'))).toBe('Design onboarding flow');
    expect(cellText(tasks, t('Wireframes'), col(tasks, 'Days left'))).toBe('✓ done');
    expect(cellText(tasks, t('Design onboarding flow'), col(tasks, 'Related docs'))).toBe('Kickoff meeting notes');
    expect(t('Design onboarding flow').docId).toBeTruthy();

    const p = (title: string) => projects.rows.find((r) => rowTitle(projects, r) === title)!;
    expect(cellText(projects, p('Onboarding revamp'), col(projects, 'Total points'))).toBe('18');
    expect(cellText(projects, p('Onboarding revamp'), col(projects, 'Progress'))).toBe('25%');
    expect(cellText(projects, p('Launch'), col(projects, 'Health'))).toBe('🟢 on track');
    expect(cellText(projects, p('Docs site'), col(projects, 'Health'))).toBe('🟡 needs love');
  });

  it('shows per-view settings: lane order, empty lane, table filter', () => {
    const { tasks } = dbs(createFeatureTour(wid));
    expect(kanbanGroups(tasks, tasks.rows)!.map((g) => g.name)).toEqual(['No Status', 'Todo', 'In progress', 'Done', 'Backlog']);
    const owner = tasks.columns.find((c) => c.name === 'Owner')!;
    expect(kanbanGroups({ ...tasks, groupBy: owner.id }, tasks.rows)!.find((g) => g.key === 'Dee')).toMatchObject({ rows: [], custom: true });
    const tableRows = visibleRows(tasks, '', 'table');
    expect(tableRows.every((r) => !r.cells[tasks.columns.find((c) => c.name === 'Done')!.id])).toBe(true);
    expect(tableRows.length).toBe(tasks.rows.length - 2);
    expect(visibleRows(tasks, '', 'kanban').length).toBe(tasks.rows.length);
    expect(viewSettings(tasks, 'kanban').hidden.length).toBeGreaterThan(0);
  });

  it('covers the rest: every rollup, every formula function, "any" filters, checkbox / multi / relation lanes', () => {
    const id = createFeatureTour(wid);
    const s = useStore.getState();
    // every database in every doc of the workspace computes cleanly
    const all: Database[] = [];
    for (const d of Object.values(s.docs))
      for (const e of d.elements) if (e.type === 'note') for (const b of e.blocks) if (b.db) all.push(b.db);
    expect(all.map((d) => d.title).sort()).toEqual(['Action items', 'Formula playground', 'Projects', 'Reading list', 'Rollup gallery', 'Tasks']);
    for (const db of all) for (const row of db.rows) for (const col of db.columns) expect(cellValue(db, row, col).error, `${db.title}.${col.name}`).toBeUndefined();

    const byTitle = (t: string) => all.find((d) => d.title === t)!;
    // rollup gallery: all 18 calculations
    const gallery = byTitle('Rollup gallery');
    const fns = gallery.columns.filter((c) => c.type === 'rollup').map((c) => c.rollup!.fn);
    expect(new Set(fns)).toEqual(new Set(ROLLUP_FNS.map((f) => f.fn)));
    const value = (name: string) => cellText(gallery, gallery.rows[0], gallery.columns.find((c) => c.name.startsWith(name))!);
    expect(value('Count all')).toBe('8');
    expect(value('Sum')).toBe('35');
    expect(value('Count unique')).toBe('3'); // Ann, Bo, Cy
    expect(value('Percent checked')).toBe('25%');

    // formula playground: every function is used somewhere
    const pg = byTitle('Formula playground');
    const exprs = pg.columns.filter((c) => c.type === 'formula').map((c) => c.formula!.toLowerCase()).join(' ');
    for (const fn of Object.keys(FUNCTIONS)) expect(exprs, fn).toContain(`${fn}(`);
    expect(cellText(pg, pg.rows[0], pg.columns.find((c) => c.name === 'Logic')!)).toBe('✓ both');
    expect(cellText(pg, pg.rows[0], pg.columns.find((c) => c.name === 'Math')!).startsWith('5 · 3')).toBe(true);

    // projects kanban: filters matched with "any" (Progress > 40 OR Lead is Bo), grouped by a formula
    const { projects } = dbs(id);
    expect(viewSettings(projects, 'kanban').filterMode).toBe('or');
    expect(visibleRows(projects, '', 'kanban').map((r) => rowTitle(projects, r))).toEqual(['Docs site', 'Launch']);
    expect(visibleRows(projects, '', 'table')).toHaveLength(3);
    expect(projects.columns.find((c) => c.id === projects.groupBy)!.type).toBe('formula');

    // checkbox and multi-select groupings
    const actions = byTitle('Action items');
    expect(kanbanGroups(actions, actions.rows)!.map((g) => [g.key, g.rows.length])).toEqual([['false', 2], ['true', 2]]);
    const reading = byTitle('Reading list');
    const lanes = kanbanGroups(reading, reading.rows)!;
    expect(lanes.find((g) => g.name === 'Design')!.rows).toHaveLength(2);
    expect(lanes.reduce((n, g) => n + g.rows.length, 0)).toBeGreaterThan(reading.rows.length); // multi: cards in several lanes

    // relation lane added by hand on Tasks (grouped by Related docs)
    const { tasks } = dbs(id);
    const docsCol = tasks.columns.find((c) => c.name === 'Related docs')!;
    expect(kanbanGroups({ ...tasks, groupBy: docsCol.id }, tasks.rows)!.find((g) => g.key === id)).toMatchObject({ custom: true, rows: [] });

    // trash and a second workspace (current workspace unchanged)
    expect(Object.values(s.docs).some((d) => d.title === 'Old draft' && d.trashed)).toBe(true);
    expect(Object.values(s.workspaces).filter((w) => w.name === 'Side project')).toHaveLength(1);
    expect(s.currentWorkspaceId).toBe(wid);
    const tour = s.docs[id];
    const note = tour.elements.find((e) => e.type === 'note' && e.inPage)!;
    const headings = note.type === 'note' ? note.blocks.filter((b) => b.type === 'h2').map((b) => b.text) : [];
    expect(headings.at(-1)).toBe('7 · Try it yourself');
  });

  it('can be created twice without duplicating tags or the collection', () => {
    createFeatureTour(wid);
    createFeatureTour(wid);
    const s = useStore.getState();
    expect(Object.values(s.tags).filter((t) => t.name === 'Sample')).toHaveLength(1);
    expect(Object.values(s.collections).filter((c) => c.name === 'Samples')).toHaveLength(1);
    expect(Object.values(s.docs).filter((d) => d.journal)).toHaveLength(1);
    expect(Object.values(s.docs).filter((d) => d.title === 'Weave feature tour')).toHaveLength(2);
    expect(Object.values(s.workspaces).filter((w) => w.name === 'Side project')).toHaveLength(1);
    expect(s.workspaces[wid].people!.map((p) => p.name)).toEqual(['Ann Lee', 'Bo Park', 'Cy Diaz']); // reused, not duplicated
  });
});
