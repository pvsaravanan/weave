import { stripAtomContent } from '@weave/core/html';

/** Caret helpers for single contentEditable blocks. Offsets are in text characters. */

function selRange(): Range | null {
  const sel = window.getSelection();
  return sel && sel.rangeCount ? sel.getRangeAt(0) : null;
}

export function caretOffset(el: HTMLElement): number {
  const r = selRange();
  if (!r || !el.contains(r.startContainer)) return 0;
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}

export function setCaret(el: HTMLElement, offset: number | 'end' | 'start') {
  el.focus({ preventScroll: true });
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  if (offset === 'start' || offset === 0) {
    range.setStart(el, 0);
  } else if (offset === 'end') {
    range.selectNodeContents(el);
    range.collapse(false);
  } else {
    let remaining = offset;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    let placed = false;
    while ((node = walker.nextNode())) {
      const len = node.textContent?.length ?? 0;
      if (remaining <= len) {
        range.setStart(node, remaining);
        placed = true;
        break;
      }
      remaining -= len;
    }
    if (!placed) {
      range.selectNodeContents(el);
      range.collapse(false);
    }
  }
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  el.scrollIntoView?.({ block: 'nearest' });
}

export function isCollapsed(): boolean {
  const s = window.getSelection();
  return !s || s.isCollapsed;
}

export function atStart(el: HTMLElement): boolean {
  return isCollapsed() && caretOffset(el) === 0;
}

export function atEnd(el: HTMLElement): boolean {
  return isCollapsed() && caretOffset(el) >= (el.textContent?.length ?? 0);
}

function caretRect(): DOMRect | null {
  const r = selRange();
  if (!r) return null;
  const rects = r.getClientRects();
  if (rects.length) return rects[0];
  const span = document.createElement('span');
  span.textContent = '​';
  const clone = r.cloneRange();
  clone.insertNode(span);
  const rect = span.getBoundingClientRect();
  span.remove();
  return rect;
}

export function caretClientRect(): DOMRect | null {
  return caretRect();
}

export function onFirstLine(el: HTMLElement): boolean {
  if (!el.textContent) return true;
  const c = caretRect();
  if (!c || (c.top === 0 && c.height === 0)) return atStart(el);
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return c.top - el.getBoundingClientRect().top < lh * 0.8;
}

export function onLastLine(el: HTMLElement): boolean {
  if (!el.textContent) return true;
  const c = caretRect();
  if (!c || (c.top === 0 && c.height === 0)) return atEnd(el);
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return el.getBoundingClientRect().bottom - c.bottom < lh * 0.8;
}

function fragHtml(frag: DocumentFragment): string {
  const div = document.createElement('div');
  div.appendChild(frag);
  return div.innerHTML;
}

/** Split the element's HTML at the caret, deleting any selected content first. */
export function splitAtCaret(el: HTMLElement): [string, string] {
  const r = selRange();
  if (!r || !el.contains(r.startContainer)) return [el.innerHTML, ''];
  if (!r.collapsed) r.deleteContents();
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(r.startContainer, r.startOffset);
  const after = document.createRange();
  after.selectNodeContents(el);
  after.setStart(r.startContainer, r.startOffset);
  return [normalizeHtml(fragHtml(before.cloneContents())), normalizeHtml(fragHtml(after.cloneContents()))];
}

/** HTML read back from a rich-text element, as it should be stored. */
export function normalizeHtml(html: string): string {
  if (html === '<br>' || html === '<br/>') return '';
  // equations / footnotes are stored as their source; their rendered content is not doc text
  return stripAtomContent(html.replace(/<br>$/, ''));
}

/** Text immediately before the caret inside the block. */
export function textBeforeCaret(el: HTMLElement): string {
  const r = selRange();
  if (!r || !el.contains(r.startContainer)) return '';
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString();
}

/** Delete `count` characters before the caret (within the current text node chain). */
export function deleteBeforeCaret(el: HTMLElement, count: number) {
  const off = caretOffset(el);
  const start = Math.max(0, off - count);
  const range = document.createRange();
  const locate = (target: number): [Node, number] => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    let rem = target;
    let last: Node = el;
    while ((n = walker.nextNode())) {
      const len = n.textContent?.length ?? 0;
      if (rem <= len) return [n, rem];
      rem -= len;
      last = n;
    }
    return [last, last.textContent?.length ?? 0];
  };
  const [sn, so] = locate(start);
  const [en, eo] = locate(off);
  range.setStart(sn, so);
  range.setEnd(en, eo);
  range.deleteContents();
  const sel = window.getSelection();
  sel?.removeAllRanges();
  range.collapse(true);
  sel?.addRange(range);
}

/** All editable block elements in visual (DOM) order inside `root`. */
export function editables(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-editable]'));
}

export function focusSibling(from: HTMLElement, dir: -1 | 1, where: 'start' | 'end' | number = dir === 1 ? 'start' : 'end') {
  const scope = from.closest('[data-editor-scope]') ?? document;
  const list = editables(scope);
  const i = list.indexOf(from);
  const next = list[i + dir];
  if (!next) return false;
  focusEditable(next, where);
  return true;
}

export function focusEditable(el: HTMLElement, where: 'start' | 'end' | number) {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    el.focus();
    const len = el.value.length;
    const pos = where === 'start' ? 0 : where === 'end' ? len : Math.min(where, len);
    el.setSelectionRange(pos, pos);
  } else {
    setCaret(el, where);
  }
}

/**
 * Focus a block as soon as it is in the DOM. React flushes store-driven renders in a
 * microtask after the event handler, so a microtask attempt lands before the next
 * keystroke; rAF is a fallback for slower (non-sync) renders.
 */
export function focusBlock(blockId: string, where: 'start' | 'end' | number = 'end') {
  let done = false;
  const attempt = () => {
    if (done) return;
    const el = document.querySelector<HTMLElement>(`[data-block-id="${blockId}"] [data-editable]`);
    if (!el || (el as HTMLElement).getAttribute('contenteditable') === 'false') return;
    done = true;
    focusEditable(el, where);
  };
  queueMicrotask(attempt);
  requestAnimationFrame(attempt);
  setTimeout(attempt, 50);
}
