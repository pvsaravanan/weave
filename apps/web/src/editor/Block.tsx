import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, Copy, Database as DatabaseIcon, FileText, GripVertical, ImagePlus, Plus, Presentation, Trash2, ArrowUp, ArrowDown, Quote, X } from 'lucide-react';
import type { Block } from '@weave/model/types';
import { blockOps, LIST_TYPES, TEXT_TYPES } from '@weave/store/ops';
import { newBlock, useStore, historyBoundary, docTitle } from '@weave/store/store';
import {
  atEnd,
  atStart,
  caretClientRect,
  caretOffset,
  deleteBeforeCaret,
  focusBlock,
  focusSibling,
  normalizeHtml,
  onFirstLine,
  onLastLine,
  splitAtCaret,
  textBeforeCaret,
  setCaret,
} from './caret';
import { useEditorUI } from './ui';
import { opensMenu } from './mention';
import { animateReorder } from './reorderMotion';
import { pickImage, turnInto, TURN_INTO, type CommandCtx } from './commands';
import { sanitizeInline, sanitizeStoredHtml, safeUrl, htmlToText } from '@weave/core/html';
import { htmlToBlocks, mdToBlocks } from '@weave/core/markdown';
import { MenuDivider, MenuItem, Popover } from '../components/ui';
import { DatabaseBlock } from './DatabaseBlock';
import { databaseFromGrid } from '@weave/core/database';
import { BookmarkBlock, FileBlock, filesToBlocks } from './ResourceBlocks';
import { useFileUrl } from '../components/useFileUrl';

export interface BlockProps {
  docId: string;
  noteId: string;
  block: Block;
  number?: number;
  readOnly?: boolean;
}

/* ---------- RichText: uncontrolled contentEditable synced with store ---------- */

function patchRefs(el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('.doc-ref').forEach((r) => {
    const t = docTitle(r.dataset.docId);
    if (r.textContent !== t) r.textContent = t;
  });
}

interface RichTextProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  html: string;
  onChange: (html: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  elRef?: React.MutableRefObject<HTMLDivElement | null>;
}

export function RichText({ html, onChange, placeholder, readOnly, elRef, className = '', ...rest }: RichTextProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  useLayoutEffect(() => {
    const el = ref.current!;
    const safe = sanitizeStoredHtml(html);
    if (normalizeHtml(el.innerHTML) !== safe) {
      el.innerHTML = safe;
      patchRefs(el);
    }
  }, [html]);
  useEffect(() => {
    if (ref.current) patchRefs(ref.current);
  });
  return (
    <div
      {...rest}
      ref={(n) => {
        ref.current = n;
        if (elRef) elRef.current = n;
      }}
      className={`rich ${className}`}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      data-editable=""
      data-placeholder={placeholder}
      spellCheck
      onInput={(e) => {
        onChange(normalizeHtml(ref.current!.innerHTML));
        rest.onInput?.(e);
      }}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        const refEl = t.closest<HTMLElement>('.doc-ref');
        if (refEl?.dataset.docId) {
          e.preventDefault();
          navigate(`/doc/${refEl.dataset.docId}`);
          return;
        }
        const a = t.closest('a');
        if (a && (e.metaKey || e.ctrlKey || readOnly)) {
          e.preventDefault();
          window.open(a.href, '_blank', 'noopener');
        }
        rest.onClick?.(e);
      }}
    />
  );
}

/* ---------- inline markdown (**bold**, *italic*, `code`, ~~strike~~) ---------- */

const INLINE_RULES: { re: RegExp; tag: string }[] = [
  { re: /`([^`]+)`$/, tag: 'code' },
  { re: /\*\*([^*]+)\*\*$/, tag: 'b' },
  { re: /~~([^~]+)~~$/, tag: 's' },
  { re: /(?:^|[^*])\*([^*\s][^*]*)\*$/, tag: 'i' },
];

function applyInlineMarkdown(): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
  const r = sel.getRangeAt(0);
  const node = r.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return false;
  if ((node.parentElement?.closest('code'))) return false;
  const text = (node.textContent ?? '').slice(0, r.startOffset);
  for (const rule of INLINE_RULES) {
    const m = text.match(rule.re);
    if (!m) continue;
    const full = rule.tag === 'i' ? m[0].replace(/^[^*]/, '') : m[0];
    const start = r.startOffset - full.length;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, r.startOffset);
    range.deleteContents();
    const el = document.createElement(rule.tag);
    el.textContent = m[1];
    range.insertNode(el);
    const after = document.createTextNode('​');
    el.after(after);
    const caret = document.createRange();
    caret.setStart(after, 1);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    return true;
  }
  return false;
}

const BLOCK_SHORTCUTS: [RegExp, Block['type'], Partial<Block>?][] = [
  [/^#\s$/, 'h1'],
  [/^##\s$/, 'h2'],
  [/^###\s$/, 'h3'],
  [/^[-*+]\s$/, 'bulleted'],
  [/^1[.)]\s$/, 'numbered'],
  [/^\[\s?\]\s$/, 'todo', { checked: false }],
  [/^\[x\]\s$/i, 'todo', { checked: true }],
  [/^>\s$/, 'quote'],
  [/^```\s?$/, 'code'],
];

/* ---------- Block menu (drag handle click) ---------- */

function BlockMenu({ ctx, anchor, onClose, block }: { ctx: CommandCtx; anchor: DOMRect; onClose: () => void; block: Block }) {
  const ops = blockOps(ctx.docId, ctx.noteId);
  if (block.type === 'table' || block.type === 'database' || block.type === 'file' || block.type === 'bookmark') {
    return (
      <Popover anchor={anchor} onClose={onClose} className="menu">
        {block.type === 'table' && (
          <MenuItem
            icon={DatabaseIcon}
            label="Convert to database"
            onClick={() => {
              const grid = (block.rows ?? []).map((r) => r.map(htmlToText));
              ops.update(ctx.blockId, { type: 'database', rows: undefined, db: databaseFromGrid(grid) });
              onClose();
            }}
          />
        )}
        <MenuItem icon={ArrowUp} label="Move up" onClick={() => (onClose(), animateReorder(ctx.blockId, () => ops.move(ctx.blockId, -1)))} />
        <MenuItem icon={ArrowDown} label="Move down" onClick={() => (onClose(), animateReorder(ctx.blockId, () => ops.move(ctx.blockId, 1)))} />
        <MenuItem icon={Copy} label="Duplicate" onClick={() => (ops.duplicate(ctx.blockId), onClose())} />
        <MenuItem icon={Trash2} label="Delete" danger onClick={() => (ops.remove(ctx.blockId), onClose())} />
      </Popover>
    );
  }
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu">
      <div className="menu-title">Turn into</div>
      {TURN_INTO.map((t) => (
        <MenuItem
          key={t.type}
          icon={t.icon}
          label={t.label}
          onClick={() => {
            turnInto(ctx, t.type);
            onClose();
          }}
        />
      ))}
      <MenuDivider />
      {block.type === 'quote' &&
        (block.caption === undefined ? (
          <MenuItem
            icon={Quote}
            label="Add attribution"
            onClick={() => {
              onClose();
              ops.update(ctx.blockId, { caption: '' });
              requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-block-id="${ctx.blockId}"] .quote-cite`)?.focus());
            }}
          />
        ) : (
          <MenuItem icon={X} label="Remove attribution" onClick={() => (ops.update(ctx.blockId, { caption: undefined }), onClose())} />
        ))}
      <MenuItem icon={ArrowUp} label="Move up" onClick={() => (onClose(), animateReorder(ctx.blockId, () => ops.move(ctx.blockId, -1)))} />
      <MenuItem icon={ArrowDown} label="Move down" onClick={() => (onClose(), animateReorder(ctx.blockId, () => ops.move(ctx.blockId, 1)))} />
      <MenuItem icon={Copy} label="Duplicate" onClick={() => (ops.duplicate(ctx.blockId), onClose())} />
      <MenuItem icon={Trash2} label="Delete" danger onClick={() => (ops.remove(ctx.blockId), onClose())} />
    </Popover>
  );
}

/* ---------- Block shell: gutter + drag & drop ---------- */

export const BlockView = memo(function BlockView(props: BlockProps) {
  const { block, docId, noteId, readOnly } = props;
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [drop, setDrop] = useState<'top' | 'bottom' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const ctx: CommandCtx = {
    docId,
    noteId,
    blockId: block.id,
    el: rootRef.current?.querySelector('[data-editable]') as HTMLElement | null,
  };

  let body: React.ReactNode;
  switch (block.type) {
    case 'code':
      body = <CodeBlock {...props} />;
      break;
    case 'divider':
      body = <hr className="divider" />;
      break;
    case 'image':
      body = <ImageBlock {...props} />;
      break;
    case 'table':
      body = <TableBlock {...props} />;
      break;
    case 'linked':
      body = <LinkedBlock {...props} />;
      break;
    case 'database':
      body = <DatabaseBlock {...props} />;
      break;
    case 'file':
      body = <FileBlock {...props} />;
      break;
    case 'bookmark':
      body = <BookmarkBlock {...props} />;
      break;
    default:
      body = <TextBlock {...props} />;
  }

  return (
    <div
      ref={rootRef}
      className={`block block-${block.type}${drop ? ` drop-${drop}` : ''}`}
      data-block-id={block.id}
      style={{ paddingLeft: (block.indent ?? 0) * 26 }}
      onDragOver={(e) => {
        if (readOnly || !(e.dataTransfer.types.includes('weave/block') || e.dataTransfer.types.includes('Files'))) return;
        // React bubbles events out of portals (record sheets, dialogs); only drops on the block itself count
        if (!e.currentTarget.contains(e.target as Node)) return;
        const isFiles = !e.dataTransfer.types.includes('weave/block');
        // a file drop an inner element (an empty file block, record attachments…) already took
        if (isFiles && e.defaultPrevented) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setDrop(e.clientY < r.top + r.height / 2 ? 'top' : 'bottom');
      }}
      onDragLeave={() => setDrop(null)}
      onDrop={(e) => {
        const where = drop;
        setDrop(null);
        if (!e.currentTarget.contains(e.target as Node)) return setDrop(null);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (!readOnly && dropped.length && !e.dataTransfer.types.includes('weave/block')) {
          if (e.defaultPrevented) return;
          // files from the computer: images become image blocks, anything else a file block (PDFs preview inline)
          e.preventDefault();
          void filesToBlocks(dropped).then((blocks) => {
            if (!blocks.length) return;
            const ops = blockOps(docId, noteId);
            historyBoundary(docId);
            if (where === 'top') {
              const n = useStore.getState().docs[docId]?.elements.find((x) => x.id === noteId);
              const list = n?.type === 'note' ? n.blocks : [];
              const i = list.findIndex((b) => b.id === block.id);
              ops.insertManyAfter(i > 0 ? list[i - 1].id : null, blocks);
            } else ops.insertManyAfter(block.id, blocks);
          });
          return;
        }
        const raw = e.dataTransfer.getData('weave/block');
        if (!raw) return;
        e.preventDefault();
        const src = JSON.parse(raw) as { docId: string; noteId: string; blockId: string };
        if (src.blockId === block.id) return;
        const ops = blockOps(docId, noteId);
        animateReorder(src.blockId, () => {
        if (src.docId === docId && src.noteId === noteId) {
          if (where === 'top') ops.moveTo(src.blockId, block.id);
          else {
            const n = useStore.getState().docs[docId].elements.find((x) => x.id === noteId);
            const blocks = n?.type === 'note' ? n.blocks : [];
            const i = blocks.findIndex((b) => b.id === block.id);
            ops.moveTo(src.blockId, blocks[i + 1]?.id === src.blockId ? blocks[i + 2]?.id ?? null : blocks[i + 1]?.id ?? null);
          }
        } else if (src.docId === docId) {
          // move across notes of the same doc
          useStore.getState().updateDoc(docId, (d) => {
            const from = d.elements.find((x) => x.id === src.noteId);
            const to = d.elements.find((x) => x.id === noteId);
            if (from?.type !== 'note' || to?.type !== 'note') return;
            const i = from.blocks.findIndex((b) => b.id === src.blockId);
            if (i < 0) return;
            const [b] = from.blocks.splice(i, 1);
            if (!from.blocks.length) from.blocks.push(newBlock());
            const j = to.blocks.findIndex((x) => x.id === block.id);
            to.blocks.splice(where === 'top' ? j : j + 1, 0, b);
          });
        }
        });
      }}
    >
      {!readOnly && (
        <div className="block-gutter" contentEditable={false}>
          <button
            className="drag-handle"
            draggable
            title="Drag to move · click for menu"
            onDragStart={(e) => {
              e.dataTransfer.setData('weave/block', JSON.stringify({ docId, noteId, blockId: block.id }));
              e.dataTransfer.effectAllowed = 'move';
              const r = rootRef.current;
              if (r) {
                e.dataTransfer.setDragImage(r, 0, 10);
                // dim it after the drag image is captured, so the image stays solid
                requestAnimationFrame(() => r.classList.add('dragging'));
              }
              document.body.classList.add('block-dragging');
            }}
            onDragEnd={() => {
              rootRef.current?.classList.remove('dragging');
              document.body.classList.remove('block-dragging');
            }}
            onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
          >
            <GripVertical size={14} />
          </button>
        </div>
      )}
      {body}
      {menu && <BlockMenu ctx={ctx} block={block} anchor={menu} onClose={() => setMenu(null)} />}
    </div>
  );
});

/* ---------- Text-like blocks ---------- */

const PLACEHOLDERS: Partial<Record<Block['type'], string>> = {
  paragraph: "Type '/' for commands",
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  bulleted: 'List',
  numbered: 'List',
  todo: 'To-do',
  quote: 'Quote',
  callout: 'Callout',
};

const CALLOUT_EMOJI = ['💡', '📌', '⚠️', '✅', '❗', '🔥', '📝', '🎯'];

function TextBlock({ docId, noteId, block, number, readOnly }: BlockProps) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const ops = blockOps(docId, noteId);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = elRef.current!;
    const ui = useEditorUI.getState();
    if (ui.menu && ui.menu.blockId === block.id && ui.menuKey?.(e)) {
      e.preventDefault();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.nativeEvent.isComposing) {
      e.preventDefault();
      historyBoundary(docId);
      const text = el.textContent ?? '';
      if (!text && block.type !== 'paragraph' && (LIST_TYPES.has(block.type) || block.type === 'quote' || block.type === 'callout')) {
        if ((block.indent ?? 0) > 0) ops.update(block.id, { indent: (block.indent ?? 1) - 1 });
        else ops.update(block.id, { type: 'paragraph', checked: undefined });
        return;
      }
      if (text === '---') {
        ops.update(block.id, { type: 'divider', text: '' });
        const id = ops.insertAfter(block.id, newBlock());
        focusBlock(id, 'start');
        return;
      }
      if (/^```\w*$/.test(text)) {
        ops.update(block.id, { type: 'code', text: '', language: text.slice(3) || 'plain' });
        focusBlock(block.id, 'start');
        return;
      }
      const [before, after] = splitAtCaret(el);
      if (!htmlToText(before) && htmlToText(after)) {
        // caret at start of a non-empty block: open a fresh line above
        const n = useStore.getState().docs[docId].elements.find((x) => x.id === noteId);
        const blocks = n?.type === 'note' ? n.blocks : [];
        const i = blocks.findIndex((b) => b.id === block.id);
        ops.insertAfter(i > 0 ? blocks[i - 1].id : null, newBlock('paragraph', '', { indent: block.indent }));
        return;
      }
      el.innerHTML = before;
      const keepType = LIST_TYPES.has(block.type);
      const nb = newBlock(keepType ? block.type : 'paragraph', after, {
        indent: block.indent,
        ...(block.type === 'todo' ? { checked: false } : {}),
      });
      useStore.getState().updateDoc(docId, (d) => {
        const n = d.elements.find((x) => x.id === noteId);
        if (n?.type !== 'note') return;
        const i = n.blocks.findIndex((b) => b.id === block.id);
        n.blocks[i].text = before;
        n.blocks.splice(i + 1, 0, nb);
      });
      focusBlock(nb.id, 'start');
      return;
    }
    if (e.key === 'Backspace' && atStart(el)) {
      e.preventDefault();
      historyBoundary(docId);
      if ((block.indent ?? 0) > 0) return ops.update(block.id, { indent: (block.indent ?? 1) - 1 });
      if (block.type !== 'paragraph') return ops.update(block.id, { type: 'paragraph', checked: undefined });
      const list = Array.from(el.closest('[data-editor-scope]')?.querySelectorAll<HTMLElement>('[data-block-id]') ?? []);
      const mine = el.closest('[data-block-id]')!;
      const prevEl = list[list.indexOf(mine as HTMLElement) - 1];
      if (prevEl && prevEl.closest('.note-editor') !== mine.closest('.note-editor')) {
        focusSibling(el, -1, 'end');
        return;
      }
      const prevLen = prevEl?.querySelector('[data-editable]')?.textContent?.length ?? 0;
      const target = ops.mergeUp(block.id);
      if (target === block.id) focusBlock(target, 'start');
      else if (target && prevEl?.querySelector('[data-editable]')) focusBlock(target, prevLen);
      // the empty line under a database/image was removed: there is nothing to type into right
      // above it, so drop the caret instead of jumping to a distant field (e.g. the doc title)
      else if (target) el.blur();
      return;
    }
    if (e.key === 'Delete' && atEnd(el)) {
      const n = useStore.getState().docs[docId].elements.find((x) => x.id === noteId);
      const blocks = n?.type === 'note' ? n.blocks : [];
      const next = blocks[blocks.findIndex((b) => b.id === block.id) + 1];
      if (next && TEXT_TYPES.has(next.type)) {
        e.preventDefault();
        const len = el.textContent?.length ?? 0;
        ops.mergeUp(next.id);
        focusBlock(block.id, len);
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const indent = Math.max(0, Math.min(6, (block.indent ?? 0) + (e.shiftKey ? -1 : 1)));
      ops.update(block.id, { indent });
      return;
    }
    if (e.key === 'ArrowUp' && !e.shiftKey && onFirstLine(el)) {
      if (focusSibling(el, -1, 'end')) e.preventDefault();
      return;
    }
    if (e.key === 'ArrowDown' && !e.shiftKey && onLastLine(el)) {
      if (focusSibling(el, 1, 'start')) e.preventDefault();
      return;
    }
    if (e.key === 'ArrowLeft' && !e.shiftKey && atStart(el)) {
      if (focusSibling(el, -1, 'end')) e.preventDefault();
      return;
    }
    if (e.key === 'ArrowRight' && !e.shiftKey && atEnd(el)) {
      if (focusSibling(el, 1, 'start')) e.preventDefault();
      return;
    }
    if (mod && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      const sel = window.getSelection();
      const txt = sel?.toString();
      if (txt) document.execCommand('insertHTML', false, `<code>${txt.replace(/</g, '&lt;')}</code>`);
      return;
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      document.execCommand('strikeThrough');
      return;
    }
    if (mod && e.key === 'Enter' && block.type === 'todo') {
      e.preventDefault();
      ops.update(block.id, { checked: !block.checked });
    }
  };

  const onInput = (e: React.FormEvent<HTMLDivElement>) => {
    const el = elRef.current!;
    const ne = e.nativeEvent as InputEvent;
    const ui = useEditorUI.getState();
    const before = textBeforeCaret(el);

    if (ne.inputType === 'insertText' && ne.data === ' ') {
      for (const [re, type, extra] of BLOCK_SHORTCUTS) {
        if (re.test(before) && block.type !== type) {
          deleteBeforeCaret(el, before.length);
          historyBoundary(docId);
          ops.update(block.id, {
            type,
            text: type === 'code' ? htmlToText(normalizeHtml(el.innerHTML)) : normalizeHtml(el.innerHTML),
            ...(type === 'code' ? { language: 'plain' } : {}),
            ...extra,
          });
          if (type === 'code') focusBlock(block.id, 'start');
          return;
        }
      }
    }
    if (ne.inputType === 'insertText' && ne.data && /[`*~]/.test(ne.data)) {
      if (applyInlineMarkdown()) {
        ops.update(block.id, { text: normalizeHtml(el.innerHTML) });
        return;
      }
    }

    if (ui.menu && ui.menu.blockId === block.id) {
      const off = caretOffset(el);
      if (off < ui.menu.start) ui.closeMenu();
      else ui.setQuery(before.slice(ui.menu.start));
      return;
    }
    if (ne.inputType === 'insertText' && (ne.data === '/' || ne.data === '@')) {
      if (opensMenu(ne.data, before)) {
        const r = caretClientRect();
        ui.openMenu({
          kind: ne.data === '/' ? 'slash' : 'mention',
          target: 'inline',
          docId,
          noteId,
          blockId: block.id,
          x: r?.left ?? 0,
          y: (r?.bottom ?? 0) + 6,
          start: before.length,
          triggerLen: 1,
          query: '',
        });
      }
    } else if (ne.inputType === 'insertText' && ne.data === '[' && before.endsWith('[[')) {
      deleteBeforeCaret(el, 2);
      ops.update(block.id, { text: normalizeHtml(el.innerHTML) });
      const r = caretClientRect();
      ui.openMenu({
        kind: 'mention',
        target: 'inline',
        docId,
        noteId,
        blockId: block.id,
        x: r?.left ?? 0,
        y: (r?.bottom ?? 0) + 6,
        start: caretOffset(el),
        triggerLen: 0,
        query: '',
      });
    }
  };

  const onPaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const el = elRef.current!;
    const files = Array.from(e.clipboardData.files);
    if (files.length) {
      e.preventDefault();
      const blocks = await filesToBlocks(files);
      if (blocks.length) ops.insertManyAfter(block.id, blocks);
      return;
    }
    const plain = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
    // rich content (web pages, Google Docs, Word): keep its formatting and structure; HTML with
    // nothing worth keeping (code editors) falls back to reading the plain text as Markdown
    const fromHtml = html ? htmlToBlocks(html) : null;
    const multiBlock = fromHtml ? fromHtml.length > 1 || plain.includes('\n') : plain.includes('\n');
    if (multiBlock) {
      e.preventDefault();
      let blocks: Block[];
      if (fromHtml) blocks = fromHtml;
      else {
        const titles = new Map(
          Object.values(useStore.getState().docs).map((d) => [d.title.toLowerCase(), d.id] as const),
        );
        const md = mdToBlocks(plain, (t) => titles.get(t.toLowerCase()));
        blocks = md.blocks;
        if (md.title) blocks.unshift(newBlock('h1', md.title));
      }
      if (!blocks.length) return;
      const [before, after] = splitAtCaret(el);
      el.innerHTML = before;
      if (after) blocks.push(newBlock('paragraph', after));
      useStore.getState().updateDoc(docId, (d) => {
        const n = d.elements.find((x) => x.id === noteId);
        if (n?.type !== 'note') return;
        const i = n.blocks.findIndex((b) => b.id === block.id);
        n.blocks[i].text = before;
        const replaceSelf = !htmlToText(before) && n.blocks[i].type === 'paragraph';
        n.blocks.splice(replaceSelf ? i : i + 1, replaceSelf ? 1 : 0, ...blocks);
      });
      focusBlock(blocks[blocks.length - 1].id, 'end');
      return;
    }
    e.preventDefault();
    if (html) document.execCommand('insertHTML', false, sanitizeInline(html));
    else document.execCommand('insertText', false, plain);
  };

  let marker: React.ReactNode = null;
  if (block.type === 'bulleted') {
    const glyph = ['•', '◦', '▪'][(block.indent ?? 0) % 3];
    marker = <span className="marker bullet">{glyph}</span>;
  } else if (block.type === 'numbered') {
    marker = <span className="marker number">{formatNumber(number ?? 1, block.indent ?? 0)}.</span>;
  } else if (block.type === 'todo') {
    marker = (
      <button
        className={`marker checkbox${block.checked ? ' checked' : ''}`}
        contentEditable={false}
        disabled={readOnly}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => ops.update(block.id, { checked: !block.checked })}
        aria-label="Toggle to-do"
      >
        {block.checked && <Check size={12} strokeWidth={3} />}
      </button>
    );
  } else if (block.type === 'callout') {
    marker = (
      <button
        className="marker emoji"
        contentEditable={false}
        disabled={readOnly}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const i = CALLOUT_EMOJI.indexOf(block.emoji ?? '💡');
          ops.update(block.id, { emoji: CALLOUT_EMOJI[(i + 1) % CALLOUT_EMOJI.length] });
        }}
        title="Change icon"
      >
        {block.emoji ?? '💡'}
      </button>
    );
  }

  return (
    <div className={`text-block${block.checked ? ' is-checked' : ''}`}>
      {marker}
      <RichText
        elRef={elRef}
        html={block.text}
        readOnly={readOnly}
        className={`t-${block.type}`}
        placeholder={PLACEHOLDERS[block.type]}
        onChange={(html) => ops.update(block.id, { text: html })}
        onKeyDown={onKeyDown}
        onInput={onInput}
        onPaste={onPaste}
        onBlur={() => {
          const ui = useEditorUI.getState();
          if (ui.menu?.blockId === block.id) setTimeout(() => ui.closeMenu(), 120);
        }}
      />
      {block.type === 'quote' && block.caption !== undefined && (
        <QuoteCite docId={docId} noteId={noteId} block={block} readOnly={readOnly} />
      )}
    </div>
  );
}

/** "— Author, Source" under a quote. Enter leaves the quote; Backspace on an empty line removes it. */
function QuoteCite({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  return (
    <div className="quote-cite-row" contentEditable={false}>
      <span className="quote-dash">—</span>
      <input
        className="quote-cite"
        value={block.caption ?? ''}
        placeholder="Author or source"
        readOnly={readOnly}
        aria-label="Quote attribution"
        onChange={(e) => ops.update(block.id, { caption: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            historyBoundary(docId);
            const id = ops.insertAfter(block.id, newBlock());
            focusBlock(id, 'start');
          } else if (e.key === 'Backspace' && !e.currentTarget.value) {
            e.preventDefault();
            ops.update(block.id, { caption: undefined });
            focusBlock(block.id, 'end');
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            focusBlock(block.id, 'end');
          }
        }}
      />
    </div>
  );
}

function formatNumber(n: number, indent: number): string {
  const style = indent % 3;
  if (style === 1) {
    let s = '';
    let x = n;
    while (x > 0) {
      x--;
      s = String.fromCharCode(97 + (x % 26)) + s;
      x = Math.floor(x / 26);
    }
    return s;
  }
  if (style === 2) {
    const romans: [number, string][] = [
      [10, 'x'],
      [9, 'ix'],
      [5, 'v'],
      [4, 'iv'],
      [1, 'i'],
    ];
    let s = '';
    let x = n;
    for (const [v, r] of romans) while (x >= v) (s += r), (x -= v);
    return s;
  }
  return String(n);
}

/* ---------- Code ---------- */

const LANGS = ['plain', 'javascript', 'typescript', 'python', 'rust', 'go', 'java', 'c', 'cpp', 'css', 'html', 'json', 'bash', 'sql', 'markdown', 'yaml'];

function CodeBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ops = blockOps(docId, noteId);
  const [copied, setCopied] = useState(false);
  useLayoutEffect(() => {
    const t = ref.current!;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [block.text]);
  return (
    <div className="code-block">
      <div className="code-head" contentEditable={false}>
        <select
          value={block.language ?? 'plain'}
          disabled={readOnly}
          onChange={(e) => ops.update(block.id, { language: e.target.value })}
        >
          {LANGS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <button
          className="icon-btn sm"
          title="Copy code"
          onClick={() => {
            void navigator.clipboard?.writeText(block.text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      <textarea
        ref={ref}
        data-editable=""
        className="code-area"
        spellCheck={false}
        readOnly={readOnly}
        value={block.text}
        placeholder="Code — ⌘↵ to exit"
        onChange={(e) => ops.update(block.id, { text: e.target.value })}
        onKeyDown={(e) => {
          const t = e.currentTarget;
          if (e.key === 'Tab') {
            e.preventDefault();
            const { selectionStart: s, selectionEnd: en, value } = t;
            const next = value.slice(0, s) + '  ' + value.slice(en);
            ops.update(block.id, { text: next });
            requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            const id = ops.insertAfter(block.id, newBlock());
            focusBlock(id, 'start');
          } else if (e.key === 'Backspace' && !t.value) {
            e.preventDefault();
            ops.update(block.id, { type: 'paragraph', text: '' });
            focusBlock(block.id, 'start');
          } else if (e.key === 'ArrowUp' && !t.value.slice(0, t.selectionStart).includes('\n')) {
            if (focusSibling(t, -1, 'end')) e.preventDefault();
          } else if (e.key === 'ArrowDown' && !t.value.slice(t.selectionEnd).includes('\n')) {
            if (focusSibling(t, 1, 'start')) e.preventDefault();
          }
        }}
      />
    </div>
  );
}

/* ---------- Image ---------- */

function ImageBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const [url, setUrl] = useState('');
  // a stored image (bytes in the file store), or an external / older inline one by URL
  const stored = useFileUrl(block.file?.id);
  const src = block.file ? stored : safeUrl(block.src, 'image');
  // no image, or one whose source isn't safe to load: offer upload / URL instead
  if (!block.file && !src) {
    return (
      <div className="image-empty" contentEditable={false}>
        <button
          className="btn"
          disabled={readOnly}
          onClick={async () => {
            const file = await pickImage();
            if (file) ops.update(block.id, { file, src: undefined });
          }}
        >
          <ImagePlus size={16} /> Upload image
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (/^https?:\/\//.test(url)) ops.update(block.id, { src: url });
          }}
        >
          <input className="input sm" placeholder="…or paste an image URL" value={url} onChange={(e) => setUrl(e.target.value)} />
        </form>
      </div>
    );
  }
  return (
    <figure className="image-block" contentEditable={false}>
      {src ? <img src={src} alt={block.caption ?? ''} draggable={false} /> : <div className="file-loading" style={{ minHeight: 120 }} />}
      <input
        className="caption"
        placeholder="Add a caption"
        value={block.caption ?? ''}
        readOnly={readOnly}
        onChange={(e) => ops.update(block.id, { caption: e.target.value })}
      />
    </figure>
  );
}

/* ---------- Table ---------- */

function TableBlock({ docId, noteId, block, readOnly }: BlockProps) {
  const ops = blockOps(docId, noteId);
  const rows = block.rows ?? [['']];
  const setRows = (next: string[][]) => ops.update(block.id, { rows: next });
  const cols = rows[0]?.length ?? 1;
  return (
    <div className="table-block" contentEditable={false}>
      <div className="table-scroll">
        <table>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c}>
                    <RichText
                      html={cell}
                      readOnly={readOnly}
                      onPaste={(e) => {
                        // a cell keeps the editor's inline formatting only, never a page's raw markup
                        if (readOnly) return;
                        e.preventDefault();
                        const html = e.clipboardData.getData('text/html');
                        const plain = e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ');
                        if (html) document.execCommand('insertHTML', false, sanitizeInline(html).replace(/<br\s*\/?>/gi, ' '));
                        else document.execCommand('insertText', false, plain);
                      }}
                      onChange={(html) => {
                        const cur = (useStore.getState().docs[docId].elements.find((x) => x.id === noteId) as { blocks: Block[] })
                          .blocks.find((b) => b.id === block.id)?.rows ?? rows;
                        const next = cur.map((rr) => rr.slice());
                        next[r][c] = html;
                        setRows(next);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const cells = Array.from(
                            (e.currentTarget.closest('table') as HTMLElement).querySelectorAll<HTMLElement>('[data-editable]'),
                          );
                          const i = cells.indexOf(e.currentTarget);
                          const nxt = cells[i + (e.shiftKey ? -1 : 1)];
                          if (nxt) setCaret(nxt, 'end');
                          else if (!e.shiftKey) setRows([...rows, Array(cols).fill('')]);
                        }
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="table-actions">
          <button className="chip" onClick={() => setRows([...rows, Array(cols).fill('')])}>
            <Plus size={12} /> Row
          </button>
          <button className="chip" onClick={() => setRows(rows.map((r) => [...r, '']))}>
            <Plus size={12} /> Column
          </button>
          {rows.length > 1 && (
            <button className="chip" onClick={() => setRows(rows.slice(0, -1))}>
              − Row
            </button>
          )}
          {cols > 1 && (
            <button className="chip" onClick={() => setRows(rows.map((r) => r.slice(0, -1)))}>
              − Column
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Linked doc card ---------- */

function LinkedBlock({ block }: BlockProps) {
  const navigate = useNavigate();
  const doc = useStore((s) => (block.docId ? s.docs[block.docId] : undefined));
  const snippet = doc
    ? doc.elements
        .flatMap((e) => (e.type === 'note' ? e.blocks : []))
        .map((b) => htmlToText(b.type === 'code' ? '' : b.text))
        .filter(Boolean)
        .join(' · ')
        .slice(0, 140)
    : '';
  return (
    <div
      className={`linked-card${doc?.trashed || !doc ? ' missing' : ''}`}
      contentEditable={false}
      tabIndex={0}
      onClick={() => doc && navigate(`/doc/${doc.id}`)}
    >
      {doc?.mode === 'edgeless' ? <Presentation size={18} /> : <FileText size={18} />}
      <div>
        <div className="linked-title">{doc ? doc.title || 'Untitled' : 'Deleted doc'}</div>
        {snippet && <div className="linked-snippet">{snippet}</div>}
        {doc?.trashed && <div className="linked-snippet">In trash</div>}
      </div>
    </div>
  );
}
