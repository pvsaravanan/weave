import type { Block, Doc } from '@weave/model/types';
import { pageNotes } from '@weave/model/pageNotes';
import { headingLevel, headingType } from '@weave/model/headings';
import { escapeHtml } from './html';
import { uid } from './id';
import { databaseFromGrid, databaseToMd } from './database';
import { footnoteHtml, htmlToText, inlineMathHtml, sanitizeInline } from './html';

/* ---------- inline ---------- */

/**
 * Inline HTML → Markdown. Footnotes are numbered into `footnotes` (their text is pushed there and
 * the reference becomes [^n]); without a collector a footnote's text is kept inline in brackets.
 */
export function inlineHtmlToMd(html: string, titleOf: (id: string) => string = () => 'Untitled', footnotes?: string[]): string {
  if (!html) return '';
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walk = (node: Node): string => {
    let s = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        s += (n.textContent ?? '').replace(/\u200b/g, '').replace(/([*_`~[\]])/g, '\\$1');
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as HTMLElement;
      const inner = walk(el);
      switch (el.tagName) {
        case 'B':
        case 'STRONG':
          s += inner.trim() ? `**${inner}**` : inner;
          break;
        case 'I':
        case 'EM':
          s += inner.trim() ? `*${inner}*` : inner;
          break;
        case 'S':
        case 'DEL':
          s += inner.trim() ? `~~${inner}~~` : inner;
          break;
        case 'CODE':
          s += '`' + (el.textContent ?? '') + '`';
          break;
        case 'A':
          s += `[${inner}](${el.getAttribute('href') ?? ''})`;
          break;
        case 'BR':
          s += '  \n';
          break;
        case 'SPAN':
          if (el.classList.contains('doc-ref')) s += `[[${titleOf(el.dataset.docId ?? '')}]]`;
          else if (el.classList.contains('inline-math')) s += `$${el.getAttribute('data-latex') ?? ''}$`;
          else if (el.classList.contains('footnote-ref')) {
            const note = el.getAttribute('data-note') ?? '';
            if (footnotes) s += `[^${footnotes.push(note)}]`;
            else if (note) s += ` [${note}]`;
          }
          else s += inner;
          break;
        default:
          s += inner;
      }
    });
    return s;
  };
  return walk(tpl.content);
}

export function inlineMdToHtml(md: string, resolveTitle?: (title: string) => string | undefined, footnotes?: Map<string, string>): string {
  const codes: string[] = [];
  let s = md.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  // $inline math$, Pandoc-style: no space just inside the $ signs and no digit right after the
  // closing one, so prices like "$5 and $10" stay text; \$ is a literal dollar
  const maths: string[] = [];
  s = s.replace(/(^|[^\\$])\$([^$\s](?:[^$]*[^$\s])?)\$(?!\d)/g, (_, pre, latex) => {
    maths.push(latex);
    return `${pre}\u0002${maths.length - 1}\u0002`;
  });
  s = escapeHtml(s.replace(/\\([*_`~[\]])/g, (_, c) => `\u0001${c.charCodeAt(0)}\u0001`));
  s = s
    // [^id] → a footnote, when the document defines it ([^id]: text)
    .replace(/\[\^([^\]\s]+)\]/g, (m, id) => (footnotes?.has(id) ? footnoteHtml(footnotes.get(id)!) : m))
    .replace(/\[\[([^\]]+)\]\]/g, (m, t) => {
      const id = resolveTitle?.(t);
      return id ? `<span class="doc-ref" data-doc-id="${id}" contenteditable="false">${t}</span>` : m;
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) =>
      /^(https?:|mailto:|#)/i.test(h) ? `<a href="${h}">${t}</a>` : t,
    )
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_]+)__/g, '<b>$1</b>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_([^_\s][^_]*)_/g, '$1<i>$2</i>');
  s = s.replace(/\u0001(\d+)\u0001/g, (_, c) => escapeHtml(String.fromCharCode(Number(c))));
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[Number(i)])}</code>`);
  s = s.replace(/\u0002(\d+)\u0002/g, (_, i) => inlineMathHtml(maths[Number(i)]));
  return s;
}

/* ---------- blocks ---------- */

export function blocksToMd(blocks: Block[], titleOf?: (id: string) => string, footnotes?: string[]): string {
  const lines: string[] = [];
  let num = 0;
  for (const b of blocks) {
    const pad = '  '.repeat(b.indent ?? 0);
    const t = b.type === 'code' || b.type === 'equation' ? b.text : inlineHtmlToMd(b.text, titleOf, footnotes);
    if (b.type !== 'numbered') num = 0;
    switch (b.type) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        lines.push(`${'#'.repeat(headingLevel(b.type))} ${t}`, '');
        break;
      case 'bulleted':
        lines.push(`${pad}- ${t}`);
        break;
      case 'numbered':
        num += 1;
        lines.push(`${pad}${num}. ${t}`);
        break;
      case 'todo':
        lines.push(`${pad}- [${b.checked ? 'x' : ' '}] ${t}`);
        break;
      case 'quote':
        lines.push(`> ${t}`, ...(b.caption ? [`> — ${b.caption}`] : []), '');
        break;
      case 'callout':
        lines.push(`> ${b.emoji ?? '💡'} ${t}`, '');
        break;
      case 'code':
        lines.push('```' + (b.language ?? ''), t, '```', '');
        break;
      case 'divider':
        lines.push('---', '');
        break;
      case 'equation':
        lines.push('$$', t, '$$', '');
        break;
      case 'image':
        // stored and inline images have no web address to point at
        lines.push(`![${b.caption ?? ''}](${b.file || b.src?.startsWith('data:') ? 'embedded-image' : b.src ?? ''})`, '');
        break;
      case 'table': {
        const rows = b.rows ?? [];
        if (rows.length) {
          const cell = (c: string) => inlineHtmlToMd(c, titleOf, footnotes).replace(/\|/g, '\\|');
          lines.push('| ' + rows[0].map(cell).join(' | ') + ' |');
          lines.push('| ' + rows[0].map(() => '---').join(' | ') + ' |');
          rows.slice(1).forEach((r) => lines.push('| ' + r.map(cell).join(' | ') + ' |'));
          lines.push('');
        }
        break;
      }
      case 'file':
        if (b.file) lines.push(`[📎 ${b.file.name.replace(/[[\]]/g, '')}](attachment:${encodeURIComponent(b.file.name)})`, '');
        break;
      case 'embed':
      case 'bookmark':
        if (b.url) lines.push(`[${(b.caption || b.url).replace(/[[\]]/g, '')}](${b.url})`, '');
        break;
      case 'linked':
        lines.push(`[[${titleOf?.(b.docId ?? '') ?? 'Untitled'}]]`, '');
        break;
      case 'database':
        if (b.db) lines.push(databaseToMd(b.db), '');
        break;
      default:
        lines.push(pad + t, '');
    }
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
}

export function docToMd(doc: Doc, titleOf?: (id: string) => string): string {
  const notes = pageNotes(doc);
  const footnotes: string[] = [];
  const body = notes.map((n) => blocksToMd(n.blocks, titleOf, footnotes)).join('\n');
  const defs = footnotes.length ? `\n${footnotes.map((f, i) => `[^${i + 1}]: ${f.replace(/\s*\n\s*/g, ' ')}`).join('\n')}\n` : '';
  return `# ${doc.title || 'Untitled'}\n\n${body}${defs}`;
}

export function mdToBlocks(
  md: string,
  resolveTitle?: (title: string) => string | undefined,
  opts: { tablesAs?: 'table' | 'database' } = {},
): { title?: string; blocks: Block[] } {
  // footnote definitions ([^id]: text) are collected up front and removed from the body
  const footnotes = new Map<string, string>();
  const lines = md
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => {
      const d = l.match(/^\[\^([^\]\s]+)\]:\s*(.*)$/);
      if (d) footnotes.set(d[1], d[2].trim());
      return !d;
    });
  const blocks: Block[] = [];
  let title: string | undefined;
  const inline = (s: string) => inlineMdToHtml(s, resolveTitle, footnotes);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const indent = Math.min(6, Math.floor((raw.match(/^ */)?.[0].length ?? 0) / 2));
    const t = line.trim();
    let m: RegExpMatchArray | null;
    // $$ display equation $$ (on one line, or $$ … $$ around several)
    if ((m = t.match(/^\$\$(.+)\$\$$/))) {
      blocks.push({ id: uid(), type: 'equation', text: m[1].trim() });
      continue;
    }
    if (t === '$$') {
      const tex: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== '$$') tex.push(lines[i++]);
      blocks.push({ id: uid(), type: 'equation', text: tex.join('\n').trim() });
      continue;
    }
    if ((m = t.match(/^```(\w*)/))) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      blocks.push({ id: uid(), type: 'code', text: code.join('\n'), language: m[1] || 'plain' });
      continue;
    }
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) {
      const level = m[1].length;
      if (level === 1 && title === undefined && blocks.length === 0) {
        title = m[2];
        continue;
      }
      blocks.push({ id: uid(), type: headingType(level), text: inline(m[2]) });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      blocks.push({ id: uid(), type: 'divider', text: '' });
      continue;
    }
    if ((m = t.match(/^[-*+]\s+\[([ xX])\]\s*(.*)$/))) {
      blocks.push({ id: uid(), type: 'todo', text: inline(m[2]), checked: m[1] !== ' ', indent });
      continue;
    }
    if ((m = t.match(/^[-*+]\s+(.*)$/))) {
      blocks.push({ id: uid(), type: 'bulleted', text: inline(m[1]), indent });
      continue;
    }
    if ((m = t.match(/^\d+[.)]\s+(.*)$/))) {
      blocks.push({ id: uid(), type: 'numbered', text: inline(m[1]), indent });
      continue;
    }
    if ((m = t.match(/^>\s?(.*)$/))) {
      blocks.push({ id: uid(), type: 'quote', text: inline(m[1]) });
      continue;
    }
    if ((m = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) {
      blocks.push({ id: uid(), type: 'image', text: '', src: m[2], caption: m[1] });
      continue;
    }
    if (t.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      const split = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));
      const rows = [split(t)];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(split(lines[i++]));
      i--;
      if (opts.tablesAs === 'database') {
        blocks.push({ id: uid(), type: 'database', text: '', db: databaseFromGrid(rows.map((r) => r.map(htmlToText))) });
      } else blocks.push({ id: uid(), type: 'table', text: '', rows });
      continue;
    }
    blocks.push({ id: uid(), type: 'paragraph', text: inline(t), indent: indent || undefined });
  }
  return { title, blocks };
}

/* ---------- rich HTML (web pages, Google Docs, Word…) → blocks ---------- */

/** formatting that makes the HTML worth more than its plain text */
const RICH = 'b,strong,i,em,u,s,del,strike,a[href],code,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre,table,hr,span[style*="font-weight"],span[style*="italic"]';
const BLOCK_TAGS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR', 'DL', 'DT', 'DD']);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'IMG', 'SVG', 'IFRAME', 'OBJECT', 'NOSCRIPT', 'TEMPLATE']);

/** Editors like Google Docs and Word mark bold / italic with styles, not tags: turn those into tags. */
function styleToTags(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
    const s = el.getAttribute('style') ?? '';
    const wrap = (tag: string) => {
      const w = document.createElement(tag);
      while (el.firstChild) w.appendChild(el.firstChild);
      el.appendChild(w);
    };
    // Google Docs wraps the whole selection in <b style="font-weight:normal">: that one is not bold
    if (/font-weight\s*:\s*(normal|[1-5]00)\b/i.test(s) && (el.tagName === 'B' || el.tagName === 'STRONG')) {
      el.replaceWith(...Array.from(el.childNodes));
      return;
    }
    if (el.tagName === 'SPAN') {
      if (/font-weight\s*:\s*(bold|[6-9]00)\b/i.test(s)) wrap('b');
      if (/font-style\s*:\s*italic/i.test(s)) wrap('i');
      if (/text-decoration[^;]*line-through/i.test(s)) wrap('s');
      if (/text-decoration[^;]*underline/i.test(s)) wrap('u');
    }
  });
}

/**
 * Pasted rich HTML → blocks, keeping inline formatting (bold, italic, links, code…) and structure
 * (headings, nested lists, to-dos, quotes, code, dividers, tables). Returns null when the HTML has
 * no formatting worth keeping — e.g. code editors, which style every line with spans — so the
 * caller can read the plain text as Markdown instead.
 */
export function htmlToBlocks(html: string): Block[] | null {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const root = tpl.content;
  if (!root.querySelector(RICH)) return null;
  styleToTags(root);
  const out: Block[] = [];
  let pending = document.createElement('div');

  const inlineHtml = (nodes: Node[]) => {
    const div = document.createElement('div');
    nodes.forEach((n) => div.appendChild(n.cloneNode(true)));
    return sanitizeInline(div.innerHTML).trim();
  };
  const push = (type: Block['type'], text: string, extra: Partial<Block> = {}) => {
    if (type !== 'divider' && type !== 'table' && !htmlToText(text).trim()) return;
    out.push({ id: uid(), type, text, ...extra });
  };
  const flush = () => {
    if (pending.childNodes.length) push('paragraph', inlineHtml(Array.from(pending.childNodes)));
    pending = document.createElement('div');
  };
  const hasBlockChild = (el: Element) => Array.from(el.children).some((c) => BLOCK_TAGS.has(c.tagName));

  const list = (el: Element, depth: number) => {
    const ordered = el.tagName === 'OL';
    for (const li of Array.from(el.children)) {
      if (li.tagName !== 'LI') continue;
      const nested = Array.from(li.children).filter((c) => c.tagName === 'UL' || c.tagName === 'OL');
      const box = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const content = Array.from(li.childNodes).filter((n) => !nested.includes(n as Element) && n !== box);
      const indent = Math.min(6, depth) || undefined;
      if (box) push('todo', inlineHtml(content), { checked: box.checked || box.hasAttribute('checked'), indent });
      else push(ordered ? 'numbered' : 'bulleted', inlineHtml(content), { indent });
      nested.forEach((n) => list(n, depth + 1));
    }
  };

  const walk = (parent: Node) => {
    for (const n of Array.from(parent.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) {
        if ((n.textContent ?? '').trim()) pending.appendChild(n.cloneNode());
        else if (pending.childNodes.length) pending.appendChild(document.createTextNode(' '));
        continue;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      const el = n as Element;
      const tag = el.tagName;
      if (SKIP_TAGS.has(tag)) continue;
      if (tag === 'BR') {
        flush();
        continue;
      }
      if (!BLOCK_TAGS.has(tag)) {
        // inline element; one that wraps blocks (e.g. <a><div>…</div></a>) is walked through
        if (hasBlockChild(el)) walk(el);
        else pending.appendChild(el.cloneNode(true));
        continue;
      }
      flush();
      if (/^H[1-6]$/.test(tag)) push(headingType(Number(tag[1])), inlineHtml(Array.from(el.childNodes)));
      else if (tag === 'UL' || tag === 'OL') list(el, 0);
      else if (tag === 'BLOCKQUOTE') {
        const parts = hasBlockChild(el) ? Array.from(el.children).map((c) => inlineHtml(Array.from(c.childNodes))) : [inlineHtml(Array.from(el.childNodes))];
        push('quote', parts.filter((p) => htmlToText(p).trim()).join('<br>'));
      } else if (tag === 'PRE') push('code', (el.textContent ?? '').replace(/\n$/, ''), { language: 'plain' });
      else if (tag === 'HR') push('divider', '');
      else if (tag === 'TABLE') {
        const rows = Array.from(el.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((td) => inlineHtml(Array.from(td.childNodes))));
        const width = Math.max(0, ...rows.map((r) => r.length));
        if (width) push('table', '', { rows: rows.map((r) => [...r, ...Array(width - r.length).fill('')]) });
      } else if (hasBlockChild(el)) walk(el);
      else push('paragraph', inlineHtml(Array.from(el.childNodes)));
      flush();
    }
  };
  walk(root);
  flush();
  return out.length ? out : null;
}
