import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  ImageIcon,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table2,
  Lightbulb,
  CalendarDays,
  Clock,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  Columns3,
  Database as DatabaseIcon,
  FileSpreadsheet,
  FileText,
  Paperclip,
  Bookmark,
  Sigma,
  Footprints,
  type LucideIcon,
} from 'lucide-react';
import type { Block, BlockType } from '@weave/model/types';
import { blockOps, TEXT_TYPES } from '@weave/store/ops';
import { newBlock, useStore } from '@weave/store/store';
import { focusBlock, setCaret } from './caret';
import { useEditorUI } from './ui';
import { formatDay, isoDay, addDays } from '@weave/core/date';
import { escapeHtml } from '@weave/core/html';
import { newDatabase, databaseFromGrid } from '@weave/core/database';
import { parseCsv, markdownTableGrid } from '@weave/core/csv';
import { pickFile, toast } from '../components/ui';
import type { Database, DbAttachment } from '@weave/model/types';
import { putFile } from '@weave/store/files';
import { defaultView, pickAndStore } from './ResourceBlocks';
import { insertInlineMath } from './MathBlocks';
import { insertFootnote } from './Footnotes';

/** Read a CSV / TSV / Markdown file into a database (first Markdown table). */
export async function importDatabaseFile(): Promise<Database | null> {
  const f = await pickFile('.csv,.tsv,.md,.markdown,.txt,text/csv,text/markdown,text/plain');
  if (!f) return null;
  const text = await f.text();
  const name = f.name.replace(/\.[^.]+$/, '');
  const grid = /\.(md|markdown)$/i.test(f.name) ? markdownTableGrid(text) : parseCsv(text);
  if (!grid || grid.length < 1 || !grid[0].length) {
    toast(`No table found in “${f.name}”`);
    return null;
  }
  const db = databaseFromGrid(grid, name);
  toast(`Imported ${db.rows.length} row${db.rows.length === 1 ? '' : 's'} from “${f.name}”`);
  return db;
}

export interface CommandCtx {
  docId: string;
  noteId: string;
  blockId: string;
  el: HTMLElement | null;
}

export interface Command {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  keywords?: string;
  hint?: string;
  run(ctx: CommandCtx): void;
}

function currentBlock(ctx: CommandCtx): Block | undefined {
  const d = useStore.getState().docs[ctx.docId];
  const n = d?.elements.find((e) => e.id === ctx.noteId);
  return n?.type === 'note' ? n.blocks.find((b) => b.id === ctx.blockId) : undefined;
}

export function turnInto(ctx: CommandCtx, type: BlockType) {
  const ops = blockOps(ctx.docId, ctx.noteId);
  const b = currentBlock(ctx);
  if (!b) return;
  const patch: Partial<Block> = { type };
  if (type === 'code') patch.text = ctx.el?.innerText ?? b.text.replace(/<[^>]+>/g, '');
  if (b.type === 'code' && TEXT_TYPES.has(type)) patch.text = escapeHtml(b.text).replace(/\n/g, '<br>');
  // a ticked to-do turned into anything else must not stay struck through
  if (type === 'todo') patch.checked = b.type === 'todo' ? b.checked : false;
  else patch.checked = undefined;
  if (type === 'callout') patch.emoji = b.emoji ?? '💡';
  if (type === 'code') patch.language = b.language ?? 'plain';
  ops.update(ctx.blockId, patch);
  focusBlock(ctx.blockId, 'end');
}

/** Insert a non-text block: replaces the current block when it is empty. */
export function insertBlock(ctx: CommandCtx, block: Block, focusNext = true) {
  const ops = blockOps(ctx.docId, ctx.noteId);
  const b = currentBlock(ctx);
  const empty = b && TEXT_TYPES.has(b.type) && !(ctx.el?.textContent ?? '').trim();
  if (empty) {
    ops.update(ctx.blockId, { ...block, id: ctx.blockId });
    block = { ...block, id: ctx.blockId };
  } else {
    ops.insertAfter(ctx.blockId, block);
  }
  if (focusNext && !TEXT_TYPES.has(block.type) && block.type !== 'code' && block.type !== 'table') {
    const next = newBlock();
    ops.insertAfter(block.id, next);
    focusBlock(next.id, 'start');
  } else {
    focusBlock(block.id, 'start');
  }
  return block.id;
}

/**
 * Pick an image and store its bytes in the file store (not inline in the doc, which would make
 * every save of the doc rewrite the whole picture). Null when cancelled or too large (a toast says why).
 */
export async function pickImage(): Promise<DbAttachment | null> {
  const f = await pickFile('image/*');
  if (!f) return null;
  try {
    return await putFile(f);
  } catch (err) {
    toast(err instanceof Error ? err.message : `Couldn’t add “${f.name}”`);
    return null;
  }
}

export function readAsDataUrl(f: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(f);
  });
}

function insertText(ctx: CommandCtx, text: string) {
  if (!ctx.el) return;
  ctx.el.focus();
  document.execCommand('insertText', false, text);
}

const t = (id: string, label: string, icon: LucideIcon, type: BlockType, keywords = '', hint = ''): Command => ({
  id,
  label,
  group: 'Basic',
  icon,
  keywords,
  hint,
  run: (ctx) => turnInto(ctx, type),
});

export const SLASH_COMMANDS: Command[] = [
  t('text', 'Text', Pilcrow, 'paragraph', 'paragraph plain'),
  t('h1', 'Heading 1', Heading1, 'h1', 'title big', '#'),
  t('h2', 'Heading 2', Heading2, 'h2', 'subtitle', '##'),
  t('h3', 'Heading 3', Heading3, 'h3', '', '###'),
  t('h4', 'Heading 4', Heading4, 'h4', 'other headings', '####'),
  t('h5', 'Heading 5', Heading5, 'h5', 'other headings', '#####'),
  t('h6', 'Heading 6', Heading6, 'h6', 'other headings', '######'),
  { ...t('bulleted', 'Bulleted list', List, 'bulleted', 'ul unordered', '-'), group: 'List' },
  { ...t('numbered', 'Numbered list', ListOrdered, 'numbered', 'ol ordered', '1.'), group: 'List' },
  { ...t('todo', 'To-do list', CheckSquare, 'todo', 'task checkbox check', '[]'), group: 'List' },
  { ...t('quote', 'Quote', Quote, 'quote', 'blockquote', '>'), group: 'Style' },
  { ...t('callout', 'Callout', Lightbulb, 'callout', 'note tip info'), group: 'Style' },
  { ...t('code', 'Code block', Code2, 'code', 'snippet pre', '```'), group: 'Style' },
  {
    id: 'divider',
    label: 'Divider',
    group: 'Style',
    icon: Minus,
    keywords: 'hr line separator',
    hint: '---',
    run: (ctx) => insertBlock(ctx, newBlock('divider')),
  },
  {
    id: 'equation',
    label: 'Equation',
    group: 'Content',
    icon: Sigma,
    keywords: 'math latex formula katex block',
    run: (ctx) => insertBlock(ctx, newBlock('equation'), false),
  },
  {
    id: 'inline-equation',
    label: 'Inline equation',
    group: 'Content',
    icon: Sigma,
    keywords: 'math latex formula katex inline',
    hint: '$…$',
    run: (ctx) => {
      if (ctx.el?.matches('.rich')) insertInlineMath(ctx.el);
    },
  },
  {
    id: 'footnote',
    label: 'Footnote',
    group: 'Content',
    icon: Footprints,
    keywords: 'note reference citation source',
    run: (ctx) => {
      if (ctx.el?.matches('.rich')) insertFootnote(ctx.el);
    },
  },
  {
    id: 'image',
    label: 'Image',
    group: 'Content',
    icon: ImageIcon,
    keywords: 'picture photo upload',
    run: async (ctx) => {
      const file = await pickImage();
      insertBlock(ctx, newBlock('image', '', file ? { file } : {}));
    },
  },
  {
    id: 'pdf',
    label: 'PDF',
    group: 'Content',
    icon: FileText,
    keywords: 'document preview embed viewer resource',
    run: async (ctx) => {
      const file = await pickAndStore('application/pdf,.pdf');
      // without a file the block waits for an upload or a drop (still PDF-only)
      insertBlock(ctx, newBlock('file', '', file ? { file, view: defaultView(file) } : { view: 'preview' }));
    },
  },
  {
    id: 'file',
    label: 'File',
    group: 'Content',
    icon: Paperclip,
    keywords: 'attachment upload resource document video audio',
    run: async (ctx) => {
      const file = await pickAndStore();
      insertBlock(ctx, newBlock('file', '', file ? { file, view: defaultView(file) } : {}));
    },
  },
  {
    id: 'bookmark',
    label: 'Bookmark',
    group: 'Content',
    icon: Bookmark,
    keywords: 'link url web resource embed website',
    run: (ctx) => {
      // keep the focus in the link field (it autofocuses), with a fresh line ready below
      const id = insertBlock(ctx, newBlock('bookmark'), false);
      blockOps(ctx.docId, ctx.noteId).insertAfter(id, newBlock());
    },
  },
  {
    id: 'table',
    label: 'Table',
    group: 'Content',
    icon: Table2,
    keywords: 'grid rows columns',
    run: (ctx) =>
      insertBlock(
        ctx,
        newBlock('table', '', {
          rows: [
            ['<b>Column 1</b>', '<b>Column 2</b>', '<b>Column 3</b>'],
            ['', '', ''],
            ['', '', ''],
          ],
        }),
      ),
  },
  {
    id: 'database',
    label: 'Database',
    group: 'Content',
    icon: DatabaseIcon,
    keywords: 'table view records properties spreadsheet',
    run: (ctx) => insertBlock(ctx, newBlock('database', '', { db: newDatabase('table') })),
  },
  {
    id: 'kanban',
    label: 'Kanban board',
    group: 'Content',
    icon: Columns3,
    keywords: 'board cards database status trello',
    run: (ctx) => insertBlock(ctx, newBlock('database', '', { db: newDatabase('kanban') })),
  },
  {
    id: 'import-db',
    label: 'Import CSV / Markdown table',
    group: 'Content',
    icon: FileSpreadsheet,
    keywords: 'import csv tsv spreadsheet excel database markdown table',
    run: async (ctx) => {
      const db = await importDatabaseFile();
      if (db) insertBlock(ctx, newBlock('database', '', { db }));
    },
  },
  {
    id: 'linked',
    label: 'Linked doc',
    group: 'Content',
    icon: Link2,
    keywords: 'reference page embed mention',
    hint: '@',
    run: (ctx) => {
      if (!ctx.el) return;
      const r = ctx.el.getBoundingClientRect();
      useEditorUI.getState().openMenu({
        kind: 'mention',
        target: 'block',
        docId: ctx.docId,
        noteId: ctx.noteId,
        blockId: ctx.blockId,
        x: r.left,
        y: r.bottom + 4,
        start: (ctx.el.textContent ?? '').length,
        triggerLen: 0,
        query: '',
      });
      setCaret(ctx.el, 'end');
    },
  },
  {
    id: 'today',
    label: 'Today',
    group: 'Date',
    icon: CalendarDays,
    keywords: 'date',
    run: (ctx) => insertText(ctx, formatDay(isoDay())),
  },
  {
    id: 'tomorrow',
    label: 'Tomorrow',
    group: 'Date',
    icon: CalendarDays,
    keywords: 'date',
    run: (ctx) => insertText(ctx, formatDay(addDays(isoDay(), 1))),
  },
  {
    id: 'yesterday',
    label: 'Yesterday',
    group: 'Date',
    icon: CalendarDays,
    keywords: 'date',
    run: (ctx) => insertText(ctx, formatDay(addDays(isoDay(), -1))),
  },
  {
    id: 'now',
    label: 'Now',
    group: 'Date',
    icon: Clock,
    keywords: 'time',
    run: (ctx) => insertText(ctx, new Date().toLocaleString()),
  },
  {
    id: 'up',
    label: 'Move up',
    group: 'Actions',
    icon: ArrowUp,
    run: (ctx) => {
      blockOps(ctx.docId, ctx.noteId).move(ctx.blockId, -1);
      focusBlock(ctx.blockId);
    },
  },
  {
    id: 'down',
    label: 'Move down',
    group: 'Actions',
    icon: ArrowDown,
    run: (ctx) => {
      blockOps(ctx.docId, ctx.noteId).move(ctx.blockId, 1);
      focusBlock(ctx.blockId);
    },
  },
  {
    id: 'duplicate',
    label: 'Duplicate',
    group: 'Actions',
    icon: Copy,
    run: (ctx) => blockOps(ctx.docId, ctx.noteId).duplicate(ctx.blockId),
  },
  {
    id: 'delete',
    label: 'Delete',
    group: 'Actions',
    icon: Trash2,
    keywords: 'remove',
    run: (ctx) => blockOps(ctx.docId, ctx.noteId).remove(ctx.blockId),
  },
];

export const TURN_INTO: { type: BlockType; label: string; icon: LucideIcon }[] = [
  { type: 'paragraph', label: 'Text', icon: Pilcrow },
  { type: 'h1', label: 'Heading 1', icon: Heading1 },
  { type: 'h2', label: 'Heading 2', icon: Heading2 },
  { type: 'h3', label: 'Heading 3', icon: Heading3 },
  { type: 'h4', label: 'Heading 4', icon: Heading4 },
  { type: 'h5', label: 'Heading 5', icon: Heading5 },
  { type: 'h6', label: 'Heading 6', icon: Heading6 },
  { type: 'bulleted', label: 'Bulleted list', icon: List },
  { type: 'numbered', label: 'Numbered list', icon: ListOrdered },
  { type: 'todo', label: 'To-do list', icon: CheckSquare },
  { type: 'quote', label: 'Quote', icon: Quote },
  { type: 'callout', label: 'Callout', icon: Lightbulb },
  { type: 'code', label: 'Code block', icon: Code2 },
];

export function filterCommands(q: string): Command[] {
  const s = q.trim().toLowerCase();
  if (!s) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter((c) => `${c.label} ${c.keywords ?? ''} ${c.id}`.toLowerCase().includes(s));
}
