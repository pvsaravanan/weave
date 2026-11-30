import { useStore, newBlock, newNote } from '@weave/store/store';
import type { Block, Database, DbColumn, DbOption, DbRef, DbRow, RollupFn, SurfaceElement } from '@weave/model/types';
import { uid } from '@weave/core/id';
import { addDays, isoDay } from '@weave/core/date';
import { newOption, ROLLUP_FNS } from '@weave/core/database';
import { escapeHtml } from '@weave/core/html';

/**
 * Builds a "Weave feature tour" doc that demonstrates (almost) every feature with real,
 * working content: rich text, all block types, doc links & backlinks, two related databases
 * (formulas, rollups, two-way and self relations, a row with its own doc, per-view filters,
 * kanban lane order and an empty lane), a whiteboard scene with frames to present, tags,
 * a collection, a favorite and a journal entry.
 *
 * Returns the id of the tour doc.
 */
export function createFeatureTour(workspaceId?: string): string {
  const s = useStore.getState();
  const wid = workspaceId ?? s.currentWorkspaceId!;
  const day = (n: number) => addDays(isoDay(), n);
  const ref = (name: string) =>
    `<span class="doc-ref" data-doc-id="${name}" contenteditable="false">${escapeHtml(useStore.getState().docs[name]?.title || 'Untitled')}</span>`;

  /* ---------- tags & docs ---------- */

  const tagId = (name: string) =>
    Object.values(useStore.getState().tags).find((t) => t.workspaceId === wid && t.name === name)?.id ?? s.createTag(wid, name);
  const tags = [tagId('Sample'), tagId('Feature tour')];

  const tourId = s.createDoc({ workspaceId: wid, title: 'Weave feature tour', tags });
  const A = { title: uid(), done: uid(), owner: uid(), due: uid() };
  const actionItems: Database = {
    title: 'Action items',
    view: 'kanban',
    groupBy: A.done, // kanban grouped by a checkbox: “unchecked” / “checked” lanes
    columns: [
      { id: A.title, name: 'Item', type: 'title' },
      { id: A.done, name: 'Done', type: 'checkbox' },
      { id: A.owner, name: 'Owner', type: 'text' },
      { id: A.due, name: 'Due', type: 'date' },
    ],
    rows: [
      ['Share the board with the team', true, 'Ann', day(-2)],
      ['Book the launch review', false, 'Cy', day(4)],
      ['Draft the announcement', false, 'Bo', day(6)],
      ['Pick a launch date', true, 'Ann', day(-1)],
    ].map(([t, d, o, due]) => ({ id: uid(), cells: { [A.title]: t, [A.done]: d, [A.owner]: o, [A.due]: due } }) as DbRow),
  };
  const notesId = s.createDoc({
    workspaceId: wid,
    title: 'Kickoff meeting notes',
    tags: [tags[0]],
    blocks: [
      newBlock('paragraph', `Notes for the ${ref(tourId)} — open it to see this doc in its backlinks.`),
      newBlock('h3', 'Decisions'),
      newBlock('bulleted', 'Ship the onboarding revamp first'),
      newBlock('bulleted', 'Docs site follows two weeks later'),
      newBlock('h3', 'Action items'),
      newBlock('paragraph', 'This board is grouped by a <b>checkbox</b> column: drag a card between the lanes to tick or untick it.'),
      newBlock('database', '', { db: actionItems }),
      newBlock('paragraph'),
    ],
  });

  /* ---------- databases ---------- */

  const tasksBlock = uid();
  const projectsBlock = uid();
  const tasksRef: DbRef = { docId: tourId, blockId: tasksBlock };
  const projectsRef: DbRef = { docId: tourId, blockId: projectsBlock };

  const [backlog, todo, doing, done] = ['Backlog', 'Todo', 'In progress', 'Done'].map((n, i) => newOption(n, [0, 1, 2, 3][i]));
  done.color = '#30a46c';
  const [design, eng, docsTag] = ['design', 'eng', 'docs'].map((n, i) => newOption(n, [5, 7, 8][i]));

  // workspace people (reused if they already exist)
  const person = (name: string) => useStore.getState().addPerson(wid, name);
  const ppl = { ann: person('Ann Lee'), bo: person('Bo Park'), cy: person('Cy Diaz') };

  const T = {
    prio: uid(), assignees: uid(),
    title: uid(), status: uid(), tags: uid(), pts: uid(), done: uid(), due: uid(), owner: uid(),
    left: uid(), projects: uid(), parent: uid(), subtasks: uid(), docs: uid(),
  };
  const P = { title: uid(), work: uid(), total: uid(), progress: uid(), health: uid(), lead: uid(), start: uid() };

  const task = (title: string, status: DbOption, tagIds: string[], pts: number, isDone: boolean, due: string | null, owner: string): DbRow => ({
    id: uid(),
    cells: { [T.title]: title, [T.status]: status.id, [T.tags]: tagIds, [T.pts]: pts, [T.done]: isDone, [T.due]: due, [T.owner]: owner },
  });
  const withMeta = (r: DbRow, prio: number, who: string[]) => {
    r.cells[T.prio] = prio;
    r.cells[T.assignees] = who;
    return r;
  };
  const tRows = {
    design: task('Design onboarding flow', doing, [design.id], 5, false, day(3), 'Ann'),
    wire: task('Wireframes', done, [design.id], 3, true, day(-4), 'Ann'),
    copy: task('Write welcome copy', todo, [docsTag.id], 2, false, day(5), 'Bo'),
    api: task('Signup API', doing, [eng.id], 8, false, day(7), 'Cy'),
    tests: task('End-to-end tests', todo, [eng.id], 3, false, day(10), 'Cy'),
    guide: task('Getting-started guide', todo, [docsTag.id], 5, false, day(14), 'Bo'),
    search: task('Docs search', backlog, [eng.id, docsTag.id], 8, false, null, 'Cy'),
    party: task('Launch party', done, [], 1, true, day(-1), 'Ann'),
  };
  withMeta(tRows.design, 8, [ppl.ann, ppl.bo]);
  withMeta(tRows.wire, 6, [ppl.ann]);
  withMeta(tRows.copy, 3, [ppl.bo]);
  withMeta(tRows.api, 9, [ppl.cy]);
  withMeta(tRows.tests, 7, [ppl.cy, ppl.ann]);
  withMeta(tRows.guide, 5, [ppl.bo]);
  withMeta(tRows.search, 2, []);
  withMeta(tRows.party, 4, [ppl.ann, ppl.bo, ppl.cy]);
  // same-database relation: Wireframes and Write welcome copy are subtasks of Design onboarding flow
  tRows.wire.cells[T.parent] = [tRows.design.id];
  tRows.copy.cells[T.parent] = [tRows.design.id];
  // relation to docs
  tRows.design.cells[T.docs] = [notesId];
  tRows.api.cells[T.docs] = [notesId];

  // the "Design onboarding flow" row gets its own doc
  const rowDocId = s.createDoc({
    workspaceId: wid,
    title: 'Design onboarding flow',
    blocks: [
      newBlock('paragraph', 'This doc belongs to a <b>database row</b>. Its properties are shown above and are editable here; renaming this doc renames the row.'),
      newBlock('h3', 'Goals'),
      newBlock('bulleted', 'Three screens, no dead ends'),
      newBlock('bulleted', 'Works with keyboard only'),
    ],
  });
  tRows.design.docId = rowDocId;

  const tasks: Database = {
    title: 'Tasks',
    view: 'kanban',
    groupBy: T.status,
    columns: [
      { id: T.title, name: 'Task', type: 'title' },
      { id: T.status, name: 'Status', type: 'select', options: [backlog, todo, doing, done] },
      { id: T.prio, name: 'Priority', type: 'priority' },
      { id: T.assignees, name: 'Assignees', type: 'person' },
      { id: T.tags, name: 'Tags', type: 'multi', options: [design, eng, docsTag] },
      { id: T.pts, name: 'Points', type: 'number' },
      { id: T.done, name: 'Done', type: 'checkbox' },
      { id: T.due, name: 'Due', type: 'date' },
      { id: T.owner, name: 'Owner', type: 'text' },
      {
        id: T.left,
        name: 'Days left',
        type: 'formula',
        formula: 'if(prop("Done"), "✓ done", if(empty(prop("Due")), "–", concat(dateBetween(prop("Due"), today(), "days"), " days")))',
      },
      // mirrored side of Projects → Work (derived, two-way)
      { id: T.projects, name: 'Project', type: 'relation', relation: { db: projectsRef, reverseOf: P.work } },
      { id: T.parent, name: 'Parent', type: 'relation', relation: { db: tasksRef, pair: T.subtasks } },
      { id: T.subtasks, name: 'Subtasks', type: 'relation', relation: { db: tasksRef, reverseOf: T.parent } },
      { id: T.docs, name: 'Related docs', type: 'relation' },
    ],
    rows: Object.values(tRows),
    views: {
      kanban: {
        // Backlog moved to the end by hand; Parent/Subtasks/Related docs hidden on cards
        laneOrder: { [T.status]: ['__none', todo.id, doing.id, done.id, backlog.id] },
        hidden: [T.parent, T.subtasks, T.docs, T.owner],
        // an empty, hand-made lane for when the board is grouped by Owner
        lanes: { [T.owner]: ['Dee'], [T.docs]: [tourId] }, // empty hand-made lanes: a text lane and a relation lane
      },
      table: {
        filters: [{ id: uid(), col: T.done, op: 'unchecked' }],
        sort: { col: T.due, dir: 'asc' },
        widths: { [T.title]: 230, [T.status]: 130, [T.prio]: 90, [T.assignees]: 150, [T.tags]: 150, [T.pts]: 90, [T.done]: 80, [T.due]: 150 },
      },
    },
  };

  const project = (title: string, work: DbRow[], lead: string, start: string): DbRow => ({
    id: uid(),
    cells: { [P.title]: title, [P.work]: work.map((r) => r.id), [P.lead]: lead, [P.start]: start },
  });
  const projects: Database = {
    title: 'Projects',
    view: 'table',
    columns: [
      { id: P.title, name: 'Project', type: 'title' },
      { id: P.work, name: 'Work', type: 'relation', relation: { db: tasksRef, pair: T.projects } },
      { id: P.total, name: 'Total points', type: 'rollup', rollup: { relation: P.work, prop: T.pts, fn: 'sum' } },
      { id: P.progress, name: 'Progress', type: 'rollup', rollup: { relation: P.work, prop: T.done, fn: 'percent_checked' } },
      {
        id: P.health,
        name: 'Health',
        type: 'formula',
        formula: 'if(prop("Progress") == 100, "✅ shipped", if(prop("Progress") >= 50, "🟢 on track", "🟡 needs love"))',
      },
      { id: P.lead, name: 'Lead', type: 'text' },
      { id: P.start, name: 'Start', type: 'date' },
    ],
    rows: [
      project('Onboarding revamp', [tRows.design, tRows.wire, tRows.copy, tRows.api], 'Ann', day(-10)),
      project('Docs site', [tRows.guide, tRows.search], 'Bo', day(2)),
      project('Launch', [tRows.tests, tRows.party], 'Cy', day(-3)),
    ],
    groupBy: P.health, // used by the kanban view: lanes follow a computed value (read-only lanes)
    views: {
      // Lead and Start are hidden in the table view (still visible in each record and in exports)
      table: { hidden: [P.lead, P.start], widths: { [P.title]: 150, [P.work]: 170, [P.total]: 86, [P.progress]: 82, [P.health]: 116 } },
      // the kanban view has its own filters, matched with "any": Progress > 40 OR Lead is Bo
      kanban: {
        filterMode: 'or',
        filters: [
          { id: uid(), col: P.progress, op: 'gt', value: 40 },
          { id: uid(), col: P.lead, op: 'is', value: 'Bo' },
        ],
        hidden: [P.work],
      },
    },
  };

  /* ---------- rollup gallery: every calculation over all tasks ---------- */

  const galleryBlock = uid();
  const G = { title: uid(), rel: uid() };
  // which task property each calculation reads
  const rollupProp: Record<RollupFn, string> = {
    show_original: T.tags, count: '__title', count_values: T.due, count_unique: T.owner, count_empty: T.due,
    percent_not_empty: T.due, sum: T.pts, average: T.pts, median: T.pts, min: T.pts, max: T.pts, range: T.pts,
    checked: T.done, unchecked: T.done, percent_checked: T.done, earliest: T.due, latest: T.due, date_range: T.due,
  };
  const propName: Record<string, string> = { __title: 'Task', [T.tags]: 'Tags', [T.due]: 'Due', [T.owner]: 'Owner', [T.pts]: 'Points', [T.done]: 'Done' };
  const galleryCols: DbColumn[] = ROLLUP_FNS.map((f) => ({
    id: uid(),
    name: `${f.label} · ${propName[rollupProp[f.fn]]}`,
    type: 'rollup',
    rollup: { relation: G.rel, prop: rollupProp[f.fn], fn: f.fn },
  }));
  const gallery: Database = {
    title: 'Rollup gallery',
    view: 'table',
    columns: [{ id: G.title, name: 'Scope', type: 'title' }, { id: G.rel, name: 'Tasks', type: 'relation', relation: { db: tasksRef } }, ...galleryCols],
    rows: [{ id: uid(), cells: { [G.title]: 'All tasks', [G.rel]: Object.values(tRows).map((r) => r.id) } }],
    views: { table: { hidden: [G.rel], widths: Object.fromEntries([[G.title, 120], ...galleryCols.map((c) => [c.id, 150])]) } },
  };

  /* ---------- formula playground: every function ---------- */

  const F = { name: uid(), a: uid(), b: uid(), text: uid(), when: uid(), flag: uid() };
  const formula = (name: string, expr: string): DbColumn => ({ id: uid(), name, type: 'formula', formula: expr });
  const formulaCols = [
    formula('Math', 'concat(round(sqrt(pow(prop("A"), 2) + pow(prop("B"), 2)), 1), " · ", floor(average(prop("A"), prop("B"))), " · ", ceil(prop("B") / 4), " · ", abs(min(prop("A"), prop("B")) - max(prop("A"), prop("B"))), " · ", sum(prop("A"), prop("B")) % 7)'),
    formula('Text', 'concat(upper(trim(prop("Text"))), " / ", lower(replace(prop("Text"), " ", "-")), " / ", length(prop("Text")))'),
    formula('Logic', 'if(contains(prop("Text"), "weave") and prop("Flag"), "✓ both", if(empty(prop("Text")) or not prop("Flag"), "–", "text only"))'),
    formula('Dates', 'if(empty(prop("When")), "no date", concat(dateBetween(prop("When"), today(), "days"), "d · +1mo ", dateAdd(prop("When"), 1, "months"), " · ", year(prop("When")), "/", month(prop("When")), "/", day(prop("When"))))'),
    formula('Convert', 'join(" | ", toText(prop("A") * 2), toNumber("40") + 2, prop("A") == prop("B"), prop("A") != 3, prop("A") >= prop("B"), prop("B") <= 10)'),
    formula('Now', 'concat("today ", today(), " · now ", now())'),
  ];
  const playground: Database = {
    title: 'Formula playground',
    view: 'table',
    columns: [
      { id: F.name, name: 'Name', type: 'title' },
      { id: F.a, name: 'A', type: 'number' },
      { id: F.b, name: 'B', type: 'number' },
      { id: F.text, name: 'Text', type: 'text' },
      { id: F.when, name: 'When', type: 'date' },
      { id: F.flag, name: 'Flag', type: 'checkbox' },
      ...formulaCols,
    ],
    rows: [
      { id: uid(), cells: { [F.name]: 'First', [F.a]: 3, [F.b]: 4, [F.text]: '  weave docs  ', [F.when]: day(10), [F.flag]: true } },
      { id: uid(), cells: { [F.name]: 'Second', [F.a]: 7, [F.b]: 7, [F.text]: 'Hello world', [F.when]: day(-30), [F.flag]: true } },
      { id: uid(), cells: { [F.name]: 'Third', [F.a]: 12, [F.b]: 5, [F.text]: '', [F.flag]: false } },
    ],
    views: {
      table: {
        widths: Object.fromEntries([[F.name, 110], [F.a, 70], [F.b, 70], [F.text, 140], [F.when, 150], [F.flag, 70], ...formulaCols.map((c) => [c.id, 260])]),
      },
    },
  };

  /* ---------- reading list: kanban grouped by a multi-select ---------- */

  const R = { title: uid(), topics: uid(), read: uid(), rating: uid(), author: uid() };
  const [tDesign, tCraft, tHistory, tScience] = ['Design', 'Craft', 'History', 'Science'].map((n, i) => newOption(n, [5, 2, 1, 3][i]));
  const book = (title: string, topics: DbOption[], read: boolean, rating: number | null, author: string): DbRow => ({
    id: uid(),
    cells: { [R.title]: title, [R.topics]: topics.map((t) => t.id), [R.read]: read, [R.rating]: rating, [R.author]: author },
  });
  const reading: Database = {
    title: 'Reading list',
    view: 'kanban',
    groupBy: R.topics, // multi-select: a book with two topics shows up in both lanes
    columns: [
      { id: R.title, name: 'Book', type: 'title' },
      { id: R.topics, name: 'Topics', type: 'multi', options: [tDesign, tCraft, tHistory, tScience] },
      { id: R.read, name: 'Read', type: 'checkbox' },
      { id: R.rating, name: 'Rating', type: 'number' },
      { id: R.author, name: 'Author', type: 'text' },
    ],
    rows: [
      book('The Design of Everyday Things', [tDesign, tScience], true, 5, 'Don Norman'),
      book('The Shape of Design', [tDesign, tCraft], false, null, 'Frank Chimero'),
      book('The Soul of a New Machine', [tHistory, tCraft], true, 4, 'Tracy Kidder'),
      book('Thinking in Systems', [tScience], false, null, 'Donella Meadows'),
    ],
  };

  /* ---------- page content ---------- */

  const illustration =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220">
        <rect width="640" height="220" rx="16" fill="#efe9ff"/>
        <path d="M60 80c40 0 40 60 80 60s40-60 80-60 40 60 80 60 40-60 80-60 40 60 80 60 40-60 80-60" fill="none" stroke="#6E56CF" stroke-width="10" stroke-linecap="round"/>
        <path d="M60 140c40 0 40-60 80-60s40 60 80 60 40-60 80-60 40 60 80 60 40-60 80-60 40 60 80 60" fill="none" stroke="#0F9D8A" stroke-opacity=".7" stroke-width="10" stroke-linecap="round"/>
      </svg>`,
    );

  const today = isoDay();
  // never edit an existing journal entry; only create today's if there is none yet
  const makeJournal = !Object.values(useStore.getState().docs).some((d) => d.workspaceId === wid && d.journal === today && !d.trashed);

  const b = (type: Block['type'], text = '', extra: Partial<Block> = {}) => newBlock(type, text, extra);
  const kbd = (k: string) => `<code>${k}</code>`;
  const blocks: Block[] = [
    b('paragraph', 'A hands-on tour: everything below is real and editable. Change anything — ' + kbd('⌘Z') + ' undoes it, even after a reload.'),
    b('callout', `New here? Press ${kbd('⌘K')} to search or run a command, and ${kbd('/')} on an empty line for the block menu.`, { emoji: '🧭' }),

    b('h2', '1 · Writing'),
    b('paragraph', 'Inline styles: <b>bold</b>, <i>italic</i>, <u>underline</u>, <s>strikethrough</s>, <code>inline code</code>, <mark>highlight</mark> and a <a href="https://example.com">link</a>. Select text for the formatting toolbar.'),
    b('paragraph', `Markdown works as you type: ${kbd('#')} heading, ${kbd('-')} bullet, ${kbd('1.')} numbered, ${kbd('[]')} to-do, ${kbd('>')} quote, ${kbd('```')} code, ${kbd('---')} divider, and ${kbd('**bold**')}, ${kbd('*italic*')}, ${kbd('`code`')}, ${kbd('~~strike~~')} inline.`),
    b('h3', 'Lists'),
    b('bulleted', 'Bullets nest with Tab'),
    b('bulleted', 'Like this', { indent: 1 }),
    b('bulleted', 'And deeper', { indent: 2 }),
    b('numbered', 'Numbered lists'),
    b('numbered', 'Switch style when nested', { indent: 1 }),
    b('numbered', 'a, b, c…', { indent: 1 }),
    b('numbered', 'Back to 2'),
    b('todo', 'Tick a to-do (or press ⌘↵ in it)', { checked: true }),
    b('todo', 'Drag the ⋮⋮ handle to reorder blocks; click it for “Turn into”, duplicate, delete', { checked: false }),
    b('quote', 'Quotes look like this. “Weave docs and whiteboards together.”', { caption: 'Add an attribution from the ⋮⋮ menu' }),
    b('callout', 'Callouts have an icon — click it to cycle through a few.', { emoji: '💡' }),
    b('code', 'function weave(docs: string[], boards: string[]) {\n  return [...docs, ...boards];\n}\n// ⌘↵ leaves a code block', { language: 'typescript' }),
    b('divider'),

    b('h2', '2 · Links between docs'),
    b('paragraph', `Type ${kbd('@')} or ${kbd('[[')} to link a doc inline: ${ref(notesId)}. That doc links back here, so both show a <b>backlink</b> at the bottom.`),
    b('linked', '', { docId: notesId }),

    b('h2', '3 · Images & tables'),
    b('image', '', { src: illustration, caption: 'Images: upload, paste, or a URL — with a caption' }),
    b('paragraph', `Files and links: ${kbd('/pdf')} previews a PDF right in the page (drag its bottom edge to resize), ${kbd('/file')} attaches any file as a card (video, audio and text preview too), and ${kbd('/bookmark')} saves a link. Or just drop files onto the page.`),
    b('bookmark', '', { url: 'https://example.com/', caption: 'Bookmarks: a card for any web resource' }),
    b('table', '', {
      rows: [
        ['<b>Shortcut</b>', '<b>What it does</b>'],
        ['⌘K', 'Quick search & commands'],
        ['⌘\\', 'Toggle the sidebar'],
        ['⌥S', 'Switch page ↔ edgeless'],
      ],
    }),
    b('paragraph', 'A simple table like this one can be turned into a database from its ⋮⋮ menu.'),

    b('h2', '4 · Databases'),
    b('paragraph', 'Two related databases. The same records can be shown as a <b>kanban</b> board or a <b>table</b>.'),
    { ...b('database', '', { db: tasks }), id: tasksBlock },
    b('bulleted', 'The board is grouped by <b>Status</b>, with a custom lane order (Backlog moved last) — drag a lane header to reorder, or use “Reset order”.'),
    b('bulleted', 'Use <b>Group by</b> to group by any column: try <i>Due</i>, <i>Points</i>, <i>Owner</i> (it has an empty hand-made lane, “Dee”) or <i>Related docs</i> (an empty relation lane for this doc). <i>Add group</i> creates more.'),
    b('bulleted', 'Switch to <b>Table</b>: that view has its own filter (<i>Done is unchecked</i>), sort and column widths. Filters, hidden columns and widths are per view.'),
    b('bulleted', '<i>Priority</i> (1–10) shows as a colored badge and <i>Assignees</i> as avatars — people are shared across the workspace; type a new name in the picker to add someone. Try <b>Group by</b> Assignees or Priority.'),
    b('bulleted', '<i>Days left</i> is a <b>formula</b>. <i>Project</i> is the mirrored side of a <b>two-way relation</b>; <i>Parent</i> ↔ <i>Subtasks</i> relate the database to itself; <i>Related docs</i> links docs.'),
    b('bulleted', '“Design onboarding flow” has <b>its own doc</b> — click the doc icon next to its title in the table.'),
    b('bulleted', 'The ⋯ menu can append rows from a CSV (two-way columns included) or export CSV.'),
    { ...b('database', '', { db: projects }), id: projectsBlock },
    b('bulleted', '<i>Total points</i> and <i>Progress</i> are <b>rollups</b> over the linked tasks (sum, % checked). <i>Health</i> is a formula that reads a rollup. Tick a task’s <i>Done</i> and watch them update.'),
    b('bulleted', '<i>Lead</i> and <i>Start</i> are hidden in this table view — show them from the sliders button, or open a record (⤢) to see every property.'),
    b('bulleted', 'Switch Projects to <b>Kanban</b>: it is grouped by the <i>Health</i> formula (computed lanes can be reordered but not dropped into), and that view has two filters matched with <b>any</b>: <i>Progress &gt; 40</i> OR <i>Lead is Bo</i>.'),
    { ...b('database', '', { db: gallery }), id: galleryBlock },
    b('bulleted', 'The <b>Rollup gallery</b> has one row linked to every task and a column for each of the 18 rollup calculations. Scroll sideways, or open the row (⤢) to see them listed.'),
    b('database', '', { db: playground }),
    b('bulleted', 'The <b>Formula playground</b> uses every formula function. Change <i>A</i>, <i>B</i>, <i>Text</i>, <i>When</i> or <i>Flag</i> and the results update; click a formula column’s header to read or edit it.'),
    b('database', '', { db: reading }),
    b('bulleted', 'The <b>Reading list</b> is grouped by a <b>multi-select</b>: a book with two topics appears in both lanes, and dragging it swaps one topic for another. The board in <i>Kickoff meeting notes</i> is grouped by a <b>checkbox</b>.'),

    b('h2', '5 · Whiteboard'),
    b('paragraph', `Switch to <b>Edgeless</b> in the header (or ${kbd('⌥S')}). This page is a note on an infinite canvas, next to a sticky note, shapes, connectors, a pen stroke, an image and two frames. Press ▶ in the zoom bar to <b>present</b> the frames as slides.`),
    b('bulleted', `Tools: select ${kbd('V')}, hand ${kbd('H')} (or hold Space and drag), note ${kbd('N')}, text ${kbd('T')}, shape ${kbd('S')}, pen ${kbd('P')}, eraser ${kbd('E')}, connector ${kbd('C')}, frame ${kbd('F')}. Zoom with ${kbd('⌘')} + scroll; ${kbd('⇧1')} fits everything.`),
    b('bulleted', 'Below the slides there are a few scribbles waiting for the eraser.'),

    b('h2', '6 · Organize & keep'),
    b('bulleted', 'This doc has <b>tags</b> (see the properties above), is in the <b>Samples</b> collection, and is starred as a <b>favorite</b> in the sidebar.'),
    b(
      'bulleted',
      makeJournal
        ? 'Today’s <b>journal</b> entry links here — open Journals in the sidebar.'
        : '<b>Journals</b> give you one doc per day — open Journals in the sidebar and use the week strip to move between days.',
    ),
    b('bulleted', 'Undo works across docs (e.g. editing a two-way relation) and survives reloads. Settings → Workspace exports everything, optionally with undo history.'),
    b('bulleted', 'Import Markdown or CSV from the sidebar; export this doc as Markdown from the ⋯ menu.'),
    b('bulleted', 'Settings → Appearance switches light / dark and the default page width.'),
    b('bulleted', 'An <b>Old draft</b> is waiting in the <b>Trash</b> (sidebar, bottom): restore it or delete it for good.'),
    b('bulleted', 'There is a second workspace, <b>Side project</b> — switch with the workspace menu at the top of the sidebar.'),

    b('h2', '7 · Try it yourself'),
    b('todo', `Press ${kbd('⌘K')}, type “reading” and open the result — or run a command like “dark theme”`),
    b('todo', `On a new line below, type ${kbd('/')} and pick a block; then try ${kbd('## ')} and ${kbd('- [] ')} at the start of a line`),
    b('todo', `Type ${kbd('@')} and link the <i>Kickoff meeting notes</i> doc`),
    b('todo', 'In the Tasks table, set a task’s <i>Project</i>, open <i>Projects</i> to see the link from the other side, then press ⌘Z — both sides undo together'),
    b('todo', 'Save the CSV below as <i>tasks.csv</i> and use Tasks → ⋯ → <b>Append rows from CSV</b>: the rows join the Onboarding project (two-way) and the second row becomes a subtask of the first (same-file link)'),
    b(
      'code',
      ['Task,Status,Tags,Points,Due,Owner,Project,Parent', `Polish onboarding emails,Todo,design,2,${day(20)},Ann,Onboarding revamp,Design onboarding flow`, `Email templates,Backlog,"design, docs",1,,Bo,Onboarding revamp,Polish onboarding emails`].join('\n'),
      { language: 'plain' },
    ),
    b('todo', 'Save the Markdown below as <i>imported.md</i> and use <b>Import Markdown / CSV</b> in the sidebar — its table becomes a database'),
    b('code', '# Imported doc\n\nSome **bold** text and a list:\n\n- one\n- two\n\n| Book | Pages | Read |\n| --- | --- | --- |\n| Dune | 412 | yes |\n| Emma | 474 | no |', { language: 'markdown' }),
    b('todo', 'Export this doc as Markdown (⋯ menu), or the whole workspace from Settings → Workspace'),
    b('todo', 'Switch to Edgeless, erase the scribbles with the eraser, then present the frames'),
    b('todo', 'Restore the Old draft from the Trash, and peek into the Side project workspace'),
  ];

  /* ---------- whiteboard scene ---------- */

  const pageNote = newNote(blocks, { x: 0, y: 0, w: 760, inPage: true, background: 'var(--note-white)' });
  const sticky = newNote(
    [b('h3', 'Canvas-only note'), b('paragraph', 'This note lives only on the whiteboard. Select it and toggle “In page” to show it in page mode.')],
    { x: 860, y: 0, w: 320, inPage: false, background: 'var(--note-yellow)' },
  );
  const shape = (text: string, kind: 'rounded' | 'ellipse' | 'diamond', x: number, y: number, fill: string, stroke: string): SurfaceElement => ({
    id: uid(), type: 'shape', shape: kind, x, y, w: 170, h: 96, fill, stroke, strokeWidth: 2, text, textColor: 'var(--c-ink)', fontSize: 20,
  });
  const idea = shape('Idea', 'rounded', 900, 330, 'var(--f-teal)', 'var(--c-teal)');
  const build = shape('Build', 'ellipse', 1140, 330, 'var(--f-blue)', 'var(--c-blue)');
  const ship = shape('Ship?', 'diamond', 1020, 500, 'var(--f-pink)', 'var(--c-pink)');
  const connect = (a: SurfaceElement, z: SurfaceElement): SurfaceElement => ({
    id: uid(), type: 'connector', x: 0, y: 0, w: 1, h: 1,
    source: { id: a.id, x: 0, y: 0 }, target: { id: z.id, x: 0, y: 0 },
    stroke: 'var(--c-gray)', strokeWidth: 2, curved: true, arrow: true,
  });
  const frame1: SurfaceElement = { id: uid(), type: 'frame', x: 860, y: 280, w: 500, h: 360, title: 'Slide 1 · Plan', background: 'var(--frame-bg)' };
  const frame2: SurfaceElement = { id: uid(), type: 'frame', x: 860, y: 700, w: 500, h: 380, title: 'Slide 2 · Sketch', background: 'var(--frame-bg)' };
  const wave: [number, number][] = Array.from({ length: 40 }, (_, i) => [i * 9, Math.round(30 + 26 * Math.sin(i / 3))]);
  const stroke: SurfaceElement = { id: uid(), type: 'brush', x: 920, y: 760, w: 351, h: 56, points: wave, color: 'var(--c-purple)', width: 5 };
  const label: SurfaceElement = { id: uid(), type: 'text', x: 920, y: 720, w: 260, h: 32, text: 'Drawn with the pen (P)', color: 'var(--c-purple)', fontSize: 22 };
  const pic: SurfaceElement = { id: uid(), type: 'image', x: 920, y: 850, w: 380, h: 131, src: illustration };
  const eraseLabel: SurfaceElement = { id: uid(), type: 'text', x: 880, y: 1120, w: 300, h: 30, text: 'Erase these with the eraser (E)', color: 'var(--c-gray)', fontSize: 20 };
  const scribble = (x: number, y: number, seed: number): SurfaceElement => {
    const pts: [number, number][] = Array.from({ length: 24 }, (_, i) => [i * 6, Math.round(20 + 16 * Math.sin(i * (0.9 + seed * 0.3)))]);
    return { id: uid(), type: 'brush', x, y, w: 138, h: 40, points: pts, color: ['var(--c-red)', 'var(--c-orange)', 'var(--c-green)'][seed], width: 4 };
  };

  /* ---------- write it all ---------- */

  useStore.getState().updateDoc(
    tourId,
    (d) => {
      d.favorite = true;
      // open the whiteboard framed on the scene next to the page note (⇧1 fits everything)
      d.viewport = { x: -470, y: 40, zoom: 0.75 };
      d.elements = [
        frame1, frame2, pageNote, sticky, idea, build, ship, connect(idea, build), connect(build, ship), connect(sticky, idea), stroke, label, pic,
        eraseLabel, scribble(880, 1160, 0), scribble(1040, 1170, 1), scribble(1200, 1160, 2),
      ];
    },
    { history: false },
  );

  // collection + journal
  const st = useStore.getState();
  const samples =
    Object.values(st.collections).find((c) => c.workspaceId === wid && c.name === 'Samples')?.id ?? st.createCollection(wid, 'Samples');
  for (const id of [tourId, notesId]) if (!useStore.getState().collections[samples].docIds.includes(id)) st.toggleInCollection(samples, id);
  // a doc in the trash, to restore or delete
  const draft = st.createDoc({
    workspaceId: wid,
    title: 'Old draft',
    tags: [tags[0]],
    blocks: [newBlock('paragraph', 'This draft was moved to the trash by the feature tour. Restore it from the Trash page, or delete it permanently.')],
  });
  useStore.getState().trashDoc(draft);

  // a second workspace (created once), without leaving the current one
  const others = Object.values(useStore.getState().workspaces);
  if (!others.some((w) => w.name === 'Side project')) {
    const current = useStore.getState().currentWorkspaceId;
    const side = useStore.getState().createWorkspace('Side project');
    useStore.getState().createDoc({
      workspaceId: side,
      title: 'Ideas',
      blocks: [newBlock('paragraph', 'Each workspace has its own docs, tags and collections. Switch back from the menu at the top of the sidebar.'), newBlock('bulleted', 'A tiny side project')],
    });
    if (current) useStore.getState().setCurrentWorkspace(current);
  }

  if (makeJournal) {
    st.createDoc({
      workspaceId: wid,
      journal: today,
      blocks: [newBlock('paragraph', `Explored the ${ref(tourId)}.`), newBlock('todo', 'Try presenting the whiteboard frames', { checked: false })],
    });
  }
  return tourId;
}
