import { useStore, newBlock, newNote } from '@weave/store/store';
import type { SurfaceElement } from '@weave/model/types';
import { uid } from '@weave/core/id';
import { newDatabase } from '@weave/core/database';
import { createFeatureTour } from './featureTour';

/** Create a starter workspace on first run. */
export function seedIfEmpty() {
  const s = useStore.getState();
  // saved data failed to load: an empty-looking store must not get a fresh workspace over it
  if (s.loadError) return;
  if (Object.keys(s.workspaces).length) {
    if (!s.currentWorkspaceId || !s.workspaces[s.currentWorkspaceId])
      s.setCurrentWorkspace(Object.keys(s.workspaces)[0]);
    return;
  }
  const wid = s.createWorkspace('My Workspace');
  const tag = s.createTag(wid, 'Getting started');

  // a small kanban board for the welcome doc
  const board = newDatabase('kanban');
  board.title = 'Getting things done';
  const [titleCol, statusCol] = board.columns;
  const [todo, doing, done] = statusCol.options!;
  const cards: [string, string][] = [
    ['Try the table view', todo.id],
    ['Add a Priority column', todo.id],
    ['Drag a card to another lane', doing.id],
    ['Open Weave', done.id],
  ];
  board.rows = cards.map(([t, st]) => ({ id: uid(), cells: { [titleCol.id]: t, [statusCol.id]: st } }));

  const canvasId = s.createDoc({ workspaceId: wid, title: 'Whiteboard tour', mode: 'edgeless', tags: [tag] });

  const welcome = s.createDoc({
    workspaceId: wid,
    title: 'Welcome to Weave',
    tags: [tag],
    blocks: [
      newBlock('paragraph', 'Weave is a local-first workspace where <b>docs</b> and <b>whiteboards</b> are the same thing, seen two ways. Everything is stored in your browser — nothing leaves your machine.'),
      newBlock('callout', 'Press <code>⌘K</code> (or <code>Ctrl K</code>) at any time to search docs or run a command.', { emoji: '💡' }),
      newBlock('h2', 'Writing'),
      newBlock('todo', "Type <code>/</code> on an empty line to open the command menu", { checked: false }),
      newBlock('todo', 'Use Markdown: <code>#</code> headings, <code>-</code> lists, <code>[]</code> to-dos, <code>&gt;</code> quotes, <code>```</code> code', { checked: false }),
      newBlock('todo', 'Select text for bold, italic, code, highlight and links', { checked: true }),
      newBlock('todo', 'Type <code>@</code> or <code>[[</code> to link another doc — backlinks show at the bottom of the linked doc', { checked: false }),
      newBlock('todo', 'Drag the ⋮⋮ handle on the left of a block to reorder it, or click it for more actions', { checked: false }),
      newBlock('h2', 'Two modes, one doc'),
      newBlock('paragraph', 'Switch between <b>Page</b> and <b>Edgeless</b> with the toggle in the header. In edgeless mode this text lives on an infinite canvas next to shapes, sticky notes, drawings, connectors and frames.'),
      newBlock('bulleted', 'Notes marked <i>In page</i> make up the page you are reading now'),
      newBlock('bulleted', 'Frames can be presented as slides'),
      newBlock('bulleted', 'Undo and redo work in both modes (<code>⌘Z</code> / <code>⇧⌘Z</code>)'),
      newBlock('h2', 'Organize'),
      newBlock('numbered', 'Tag docs from the properties row under the title'),
      newBlock('numbered', 'Group docs into collections from the sidebar'),
      newBlock('numbered', 'Keep a daily journal — one doc per day'),
      newBlock('paragraph', 'Track work with a <b>database</b> — type <code>/database</code> or <code>/kanban</code>. Same records, shown as a table or a board:'),
      newBlock('database', '', { db: board }),
      newBlock('linked', '', { docId: canvasId }),
      newBlock('code', 'const weave = docs + whiteboards;\nconsole.log("Happy weaving!");', { language: 'javascript' }),
    ],
  });

  // a small edgeless scene for the tour doc
  const n1 = newNote(
    [
      newBlock('h2', 'This is a note'),
      newBlock('paragraph', 'Double-click to edit. Notes hold full rich text, just like a page.'),
      newBlock('bulleted', 'Drag to move, handles to resize'),
      newBlock('bulleted', 'Toolbar at the bottom for tools'),
    ],
    { x: 40, y: 60, w: 420, inPage: true },
  );
  const s1: SurfaceElement = {
    id: uid(), type: 'shape', shape: 'rounded', x: 560, y: 60, w: 200, h: 110,
    fill: 'var(--f-teal)', stroke: 'var(--c-teal)', strokeWidth: 2, text: 'Idea', textColor: 'var(--c-ink)', fontSize: 20,
  };
  const s2: SurfaceElement = {
    id: uid(), type: 'shape', shape: 'ellipse', x: 860, y: 230, w: 190, h: 110,
    fill: 'var(--f-yellow)', stroke: 'var(--c-orange)', strokeWidth: 2, text: 'Plan', textColor: 'var(--c-ink)', fontSize: 20,
  };
  const s3: SurfaceElement = {
    id: uid(), type: 'shape', shape: 'diamond', x: 560, y: 330, w: 200, h: 130,
    fill: 'var(--f-pink)', stroke: 'var(--c-pink)', strokeWidth: 2, text: 'Ship?', textColor: 'var(--c-ink)', fontSize: 20,
  };
  const conn = (a: SurfaceElement, b: SurfaceElement): SurfaceElement => ({
    id: uid(), type: 'connector', x: 0, y: 0, w: 1, h: 1,
    source: { id: a.id, x: 0, y: 0 }, target: { id: b.id, x: 0, y: 0 },
    stroke: 'var(--c-gray)', strokeWidth: 2, curved: true, arrow: true,
  });
  const frame: SurfaceElement = {
    id: uid(), type: 'frame', x: 520, y: 10, w: 580, h: 490, title: 'Workflow', background: 'var(--frame-bg)',
  };
  const label: SurfaceElement = {
    id: uid(), type: 'text', x: 40, y: 380, w: 300, h: 40, text: 'Sketch with the pen (P) ✏️', color: 'var(--c-purple)', fontSize: 26,
  };
  useStore.getState().updateDoc(
    canvasId,
    (d) => {
      d.elements = [frame, n1, s1, s2, s3, conn(s1, s2), conn(s2, s3), conn(n1, s1), label];
    },
    { history: false },
  );
  // the full feature tour, linked near the top of the welcome doc
  const tour = createFeatureTour(wid);
  useStore.getState().updateDoc(
    welcome,
    (d) => {
      const n = d.elements.find((e) => e.type === 'note');
      if (n?.type === 'note') n.blocks.splice(2, 0, newBlock('paragraph', 'Want to see everything at once? Open the feature tour:'), newBlock('linked', '', { docId: tour }));
    },
    { history: false },
  );
  s.setCurrentWorkspace(wid);
  return welcome;
}
