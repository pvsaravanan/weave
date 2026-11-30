# Weave

A local-first workspace where **docs and whiteboards are the same thing, seen two ways**.
Write in a block editor, then flip the same doc onto an infinite canvas to sketch, diagram
and present around it. Everything is stored in your browser (IndexedDB); nothing leaves your machine.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 (extra flags pass through: npm run dev -- --port 3000)
npm run build      # static build in apps/web/dist/ (relative paths, host anywhere)
npm test           # unit tests for every package (vitest)
npm run typecheck  # type-check every package
```

Weave is an npm workspaces monorepo. Run commands from the repo root; to work on one package,
use `-w`, e.g. `npm test -w @weave/core`.

## Features

**Docs (page mode)**
- Block editor: text, headings 1–3, bulleted / numbered / to-do lists (nested via Tab), quote,
  callout, code (16 languages), divider, image (upload, paste, URL), table, linked-doc card
- Quotes with an optional attribution line (block menu → *Add attribution*)
- **PDF preview** (`/pdf`): the PDF shows as just its pages, fitted to the width, identical in every
  browser (drawn with pdf.js, loaded only when a PDF is on screen; text stays selectable). The sliders
  button switches to the browser's own viewer with its tools (page controls, zoom, search, print);
  drag the bottom edge to resize, collapse it to a card, open it in a tab or download it. pdf.js's
  fonts, character maps and decoders ship with the app (`build-tools/pdfjs-assets.mjs`), so nothing is fetched
- **Files** (`/file`, or drop / paste files onto the page): a card with type, size and download;
  video, audio, images and text files can preview inline too. Stored in IndexedDB like attachments
  (up to 25 MB), included in workspace export
- **Bookmarks** (`/bookmark`): a card for a web resource with an editable title (nothing is fetched,
  so it works offline)
- `/` command menu, Markdown shortcuts (`#`, `-`, `1.`, `[]`, `>`, ```` ``` ````, `---`) and inline
  `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`
- Selection toolbar: bold, italic, underline, strike, code, highlight, links
- Doc references with `@` or `[[`, backlinks panel, outline panel
- Attachments and comments on docs and on database records (files stored in IndexedDB, up to 25 MB each;
  comments signed with your name from Settings)
- Drag handle to reorder blocks; block menu (turn into, move, duplicate, delete)
- Databases (`/database`, `/kanban`), the same records shown as a table or a kanban board:
  - Columns: text, number, select, multi-select, checkbox, date, **person** (assignee avatars;
    people are shared across the workspace), **priority** (1–10 colored badge), **relation** (links to docs, or
    to rows of any database in the workspace; optionally **two-way**, which adds a mirrored column
    to the other database, derived from this one so the two sides never disagree), **rollup** (count, sum, average, median, min/max,
    range, % checked, earliest/latest date… over a relation's linked rows) and **formula** (e.g.
    `if(prop("Done"), "✓", dateBetween(prop("Due"), today(), "days"))`, a sandboxed interpreter
    with ~35 functions; no `eval`)
  - Filters with conditions (contains, is, >, before, is empty, is checked…) matched with *all* or
    *any*; hidden columns, column widths, filters and sort are kept per view
  - Kanban grouped by any column except the title: select / multi-select / checkbox, text,
    number and date (a lane per value), relations (a lane per linked doc or row), and formula /
    rollup columns (lanes follow the computed value). Dragging a card to a lane sets its value;
    multi-valued columns swap the value; computed lanes allow reordering only. Text, number,
    date and relation groupings can also have lanes added by hand, which stay even when empty.
    Drag a lane's header to reorder lanes (saved per grouping column; *Reset order* restores
    the natural order)
  - Changing a relation's target, or deleting / retyping a two-way relation, asks for
    confirmation and spells out what will be removed (all undoable)
  - Any row can be opened as its own full doc; the titles stay in sync and the doc shows the row's
    editable properties. Relations and row docs appear as backlinks
  - Import CSV / TSV / Markdown tables (`/import`, the sidebar importer, or *Convert to database*
    on a table block), with column types inferred; **append CSV rows** to an existing database
    with a column-mapping dialog (match, new column or skip; optional duplicate skipping; two-way
    columns are written through to the other database; relations to the same database can
    refer to rows added by the same file);
    export to CSV or Markdown
- Paste Markdown to create blocks; paste images
- Undo / redo (`⌘Z` / `⇧⌘Z`). An action that changes several docs (e.g. a two-way relation
  whose databases live in different docs) is one transaction: undoing it from any of those docs
  reverts all of them. Edits made to another doc from the page you're on are undoable there. If
  the other doc was edited afterwards, it is left alone and a notice says so. Undo history is
  saved with your docs (last 100 steps per doc, deduplicated snapshots), so it survives reloads,
  and can optionally be included in a workspace export; clear it from Settings → Workspace

**Whiteboard (edgeless mode)**
- Infinite canvas with pan (scroll, space-drag, hand tool) and zoom (`⌘`+scroll, pinch)
- Notes containing full rich text; notes marked *In page* form the page view
- PDFs, files and bookmarks in notes: use `/pdf`, `/file` or `/bookmark` in a note, drop files on
  the canvas (each drop becomes a note), or paste a link to get a bookmark note. A PDF scrolls under
  the mouse wheel without editing the note, and its pages are redrawn at the zoom level so they stay sharp
- Shapes (rectangle, rounded, ellipse, diamond, triangle) with text, fill / border / text colours
- Text, pen, eraser, connectors (bound to elements, curved or straight, arrowheads), frames, images
- Select, marquee, move, resize, duplicate, copy / paste, z-order, nudge with arrows
- Present frames as slides

**Organize**
- Multiple workspaces, all docs list (filter, sort, time groups, bulk actions)
- Favorites, tags (colours), collections, recent docs, daily journals with a week strip
- Trash with restore / permanent delete
- Quick search `⌘K` across titles and content, with commands
- Import Markdown; export Markdown, JSON or print/PDF; whole-workspace export/import
- Light / dark / system theme; full-width pages; Plus Jakarta Sans throughout (bundled, works offline)

## Feature tour

New workspaces include a **Weave feature tour** doc (linked from *Welcome to Weave*) that shows
every feature with working content. To add one to an existing workspace, press `⌘K` and run
*Create feature tour doc*, or use Settings → Workspace → Feature tour.

## Architecture

```
apps/
  web/              @weave/web — the Vite + React app
packages/
  model/            @weave/model — data model types (no dependencies)
  core/             @weave/core — framework-free logic
  store/            @weave/store — state, persistence and undo
  test-utils/       @weave/test-utils — shared test helpers
```

Packages depend only downward (`model` ← `core` ← `store` ← `web`) and expose their TypeScript
source as subpaths, e.g. `import { visibleRows } from '@weave/core/database'`, so there is no
build step between packages.

| Package | Purpose |
| --- | --- |
| `packages/model` | Workspaces, docs, blocks, databases and canvas elements; page order of notes |
| `packages/core` | Database engine (columns, relations, rollups, kanban), sandboxed formula interpreter, Markdown / rich HTML / CSV conversion, HTML sanitizing and URL allow-list, dates, geometry, ids |
| `packages/store` | Zustand + Immer store with incremental IndexedDB persistence (one record per doc, plus workspace meta and per-doc undo history, written only when changed), failed-write retry and unload journal, transactional cross-doc undo (`historyCodec.ts`), attachment storage, workspace import / export, block / element operations, single-tab lock |
| `packages/test-utils` | In-memory `idb-keyval` used by tests |
| `apps/web/src/editor` | contentEditable block editor, slash & mention menus, format toolbar, database and file blocks, PDF previews |
| `apps/web/src/edgeless` | Canvas renderer, interaction state machine, toolbars |
| `apps/web/src/pages`, `apps/web/src/components` | App shell, sidebar, lists, doc page, quick search, settings |
| `apps/web/src/onboarding` | Starter workspace and feature tour |

Each package keeps its tests in `test/`.

A doc is a list of surface elements. Page mode renders the `note` elements marked `inPage`.
Edgeless mode renders every element on the canvas. Undo snapshots are cheap because Immer keeps
previous doc states structurally shared.

## License

Licensed under the [Apache License 2.0](LICENSE).
